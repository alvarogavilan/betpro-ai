"""Data collector: one append-only JSONL file per game. Runs indefinitely.

- Every discovery_interval_s: find open + recent KXEBASKETBALLGAME events and
  their milestone IDs; start tracking games inside the pregame window or live.
- Tracked games: live_data polled at the fastest clean rate (adaptive, see
  ebball.collector.score_feed); orderbook + trades recorded via websocket (if the API
  key loads) or REST polling.
- One append-only JSONL file per game: <logger.out_dir>/<event_ticker>.jsonl.
- Errors -> <logger.log_dir>/logger.log (all) and errors.log (warnings+).
- Heartbeat line every heartbeat_interval_s -> <logger.log_dir>/heartbeat.log.

Usage:
    python -m ebball.collector.logger                 # all games in the series
    python -m ebball.collector.logger --ticker KXEBASKETBALLGAME-26NOV180726KYLEMELO
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import logging
import logging.handlers
import random
import time
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx

from ebball.collector.kalshi_client import KalshiREST, RateLimiter, Signer
from ebball.collector.kalshi_ws import KalshiWS
from ebball.collector.score_feed import LiveDataFeed, extract_items
from ebball.util import ROOT, load_config, load_env, now_ms

log = logging.getLogger("logger")

FINAL_STATUSES = {"complete", "completed", "closed", "ended", "finished",
                  "cancelled", "canceled", "abandoned", "settled"}
RECORDING = ("pregame", "live", "final")


# ---------------------------------------------------------------- logging

class ErrorCounter(logging.Handler):
    def __init__(self):
        super().__init__(level=logging.WARNING)
        self.count = 0
        self.last = ""

    def emit(self, record):
        self.count += 1
        self.last = record.getMessage()[:200]


def setup_logging(log_dir: Path, console_output: bool = True) -> ErrorCounter:
    log_dir.mkdir(parents=True, exist_ok=True)
    fmt = logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s")
    root = logging.getLogger()
    root.setLevel(logging.INFO)
    for h in list(root.handlers):
        root.removeHandler(h)
    main = logging.handlers.RotatingFileHandler(log_dir / "logger.log", maxBytes=20_000_000,
                                                backupCount=5, encoding="utf-8")
    main.setFormatter(fmt)
    errs = logging.handlers.RotatingFileHandler(log_dir / "errors.log", maxBytes=20_000_000,
                                                backupCount=5, encoding="utf-8")
    errs.setLevel(logging.WARNING)
    errs.setFormatter(fmt)
    counter = ErrorCounter()
    handlers = [main, errs, counter]
    if console_output:
        # Off under the supervisor: a Windows console in QuickEdit "Select" mode blocks
        # every write to it, which froze the logger for 10 h on 2026-11-19.
        console = logging.StreamHandler()
        console.setFormatter(fmt)
        handlers.append(console)
    for h in handlers:
        root.addHandler(h)
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("websockets").setLevel(logging.WARNING)
    return counter


# ---------------------------------------------------------------- per-game file

class GameWriter:
    """Append-only JSONL. Never truncates; reopening appends."""

    def __init__(self, path: Path):
        self.path = path
        self._f = None
        self.lines = 0

    def write(self, kind: str, **fields) -> None:
        try:
            if self._f is None:
                self.path.parent.mkdir(parents=True, exist_ok=True)
                self._f = open(self.path, "a", encoding="utf-8")
            self._f.write(json.dumps({"kind": kind, **fields}, separators=(",", ":")) + "\n")
            self._f.flush()
            self.lines += 1
        except Exception as e:
            log.error("write failed for %s (%s: %s)", self.path.name, type(e).__name__, e)
            self.close()

    def close(self) -> None:
        try:
            if self._f:
                self._f.close()
        except Exception:
            pass
        self._f = None


@dataclass
class Game:
    event_ticker: str
    milestone_id: str
    start_ms: int
    title: str
    markets: list[str]
    writer: GameWriter
    state: str = "pregame"
    status: str = ""
    final_at_mono: float | None = None    # time.monotonic() at final (wall-clock jumps don't move it)
    ob_hash: dict = field(default_factory=dict)
    seen_trades: set = field(default_factory=set)
    trades_min_ts: dict = field(default_factory=dict)


def parse_iso_ms(s: str | None) -> int | None:
    if not s:
        return None
    try:
        return int(datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp() * 1000)
    except ValueError:
        return None


# ---------------------------------------------------------------- the logger

class Logger:
    def __init__(self, cfg: dict, env: dict, ticker_filter: list[str], errors: ErrorCounter):
        self.cfg = cfg
        self.lc = cfg["logger"]
        self.md = cfg["market_data"]
        self.series = cfg["kalshi"]["series_ticker"]
        self.filter = ticker_filter
        self.errors = errors
        self.out_dir = ROOT / self.lc["out_dir"]
        self.log_dir = ROOT / self.lc["log_dir"]
        self.games: dict[str, Game] = {}          # event_ticker -> Game
        self.by_milestone: dict[str, Game] = {}
        self.by_market: dict[str, Game] = {}
        self.done: dict[str, int] = {}            # event_ticker -> done time (ms)
        self.no_milestone: dict[str, int] = {}    # event_ticker -> last failed lookup (ms)
        self.upcoming: list[tuple[int, str]] = []
        self.started_mono = time.monotonic()
        self.last_discovery_mono: float | None = None
        self.skew_alert = self.log_dir / "ALERT_CLOCK_SKEW.txt"

        self.signer = None
        mode = self.md["mode"]
        if mode in ("auto", "ws"):
            self.signer = Signer.from_env(env)
            if self.signer is None and mode == "ws":
                log.error("market_data.mode=ws but no usable API key; falling back to REST")
        self.market_mode = "ws" if self.signer else "rest"
        log.info("market data mode: %s", self.market_mode)

        timeout = cfg["score_feed"]["request_timeout_s"]
        limits = httpx.Limits(max_keepalive_connections=10, max_connections=20)
        headers = {"User-Agent": "ebball-logger/0.1"}
        self.feed_http = httpx.AsyncClient(timeout=timeout, limits=limits, headers=headers)
        self.rest_http = httpx.AsyncClient(timeout=timeout, limits=limits, headers=headers)
        self.rest = KalshiREST(self.rest_http, cfg["kalshi"]["base_url_v2"],
                               RateLimiter(self.md["rest_max_rps"]))
        self.feed = LiveDataFeed(self.feed_http, cfg, self._polled_milestones, self._on_live_data)
        self.ws = (KalshiWS(self.md["ws_url"], self.md["ws_path"], self.signer,
                            self._on_ws_message, self._on_ws_status) if self.signer else None)
        self._hb_prev = {"rest_req": 0, "rest_err": 0, "rest_429": 0, "ws_msgs": 0, "errors": 0}

    # ---- helpers

    def _polled_milestones(self):
        return [g.milestone_id for g in self.games.values()]

    def _recording_markets(self) -> set[str]:
        return {m for g in self.games.values() if g.state in RECORDING for m in g.markets}

    def _sync_ws(self) -> None:
        if self.ws:
            self.ws.set_markets(self._recording_markets())

    def _set_state(self, g: Game, new: str, reason: str = "") -> None:
        if g.state == new:
            return
        log.info("%s: %s -> %s %s", g.event_ticker, g.state, new, reason)
        g.writer.write("state", t=now_ms(), **{"from": g.state, "to": new, "reason": reason})
        g.state = new
        if new == "final":
            g.final_at_mono = time.monotonic()
        if new == "done":
            self._untrack(g)
        self._sync_ws()

    def _untrack(self, g: Game) -> None:
        self.games.pop(g.event_ticker, None)
        self.by_milestone.pop(g.milestone_id, None)
        for m in g.markets:
            self.by_market.pop(m, None)
        self.feed.forget(g.milestone_id)
        self.done[g.event_ticker] = now_ms()
        g.writer.close()

    def _apply_status(self, g: Game, status: str) -> None:
        g.status = status
        if status == "live" and g.state == "pregame":
            self._set_state(g, "live", "status=live")
        elif status in FINAL_STATUSES and g.state in ("pregame", "live"):
            self._set_state(g, "final", f"status={status}")

    def _sched_now(self) -> int:
        """Now on Kalshi's clock, for comparisons with its schedule (milestone start_date).

        Equals now_ms() unless the machine clock is off by more than max_clock_skew_s; then it is
        corrected by the skew measured from REST Date headers. Recorded timestamps always stay on the
        machine clock. (On 2026-11-22..28 the clock ran 3 h fast and every game that went live after
        its scheduled start was dropped as 'never went live' at that start.)"""
        t = now_ms()
        skew = self.rest.skew_ms
        if skew is not None and abs(skew) > self.lc.get("max_clock_skew_s", 5) * 1000:
            return t - skew
        return t

    def _lifecycle(self) -> None:
        ts = self._sched_now()
        mono = time.monotonic()
        for g in list(self.games.values()):
            if g.state == "final" and g.final_at_mono is not None \
                    and mono - g.final_at_mono > self.lc["postgame_grace_s"]:
                self._set_state(g, "done", "postgame grace elapsed")
            elif g.state == "pregame" and ts - g.start_ms > self.lc["stale_after_hours"] * 3_600_000:
                self._set_state(g, "done", "never went live")

    # ---- live_data

    def _on_live_data(self, milestone_id: str, record: dict, details: dict) -> None:
        g = self.by_milestone.get(milestone_id)
        if not g:
            return
        g.writer.write("live_data", **record, details=details)
        for ev in record["events"]:
            g.writer.write("score_event", t_recv=record["t_recv"], t_prev_recv=record["t_prev_recv"], **ev)
        self._apply_status(g, str(details.get("status") or ""))

    # ---- websocket

    def _on_ws_message(self, msg: dict, t_recv: int) -> None:
        ticker = (msg.get("msg") or {}).get("market_ticker")
        g = self.by_market.get(ticker) if ticker else None
        if g:
            g.writer.write("ws", t_recv=t_recv, msg=msg)

    def _on_ws_status(self, kind: str, info: dict) -> None:
        t = now_ms()
        for g in self.games.values():
            if g.state in RECORDING:
                g.writer.write("feed_status", t=t, source="ws", status=kind, **info)

    # ---- discovery

    async def discover(self) -> None:
        t = now_ms()
        ts = self._sched_now()   # vs. Kalshi's schedule
        since = datetime.fromtimestamp(ts / 1000, timezone.utc) - timedelta(hours=self.lc["lookback_hours"])
        events = await self.rest.open_events(self.series)
        open_events = {e["event_ticker"]: e for e in events}
        milestones = await self.rest.milestones_since(self.cfg["kalshi"]["competition"],
                                                      since.strftime("%Y-%m-%dT%H:%M:%SZ"))
        by_event: dict[str, dict] = {}
        for m in milestones:
            tickers = set((m.get("details") or {}).get("main_game_event_ticker", "").split()) | \
                      set(m.get("primary_event_tickers") or [])
            for et in tickers:
                if et.startswith(self.series):
                    by_event[et] = m

        # Open events whose milestone isn't in the recent list: look up individually
        # (cached negative results for an hour, max 20 lookups per round).
        lookups = 0
        for et in open_events:
            if et in by_event or et in self.done or lookups >= 20:
                continue
            if t - self.no_milestone.get(et, 0) < 3_600_000:
                continue
            lookups += 1
            try:
                ms = await self.rest.milestones_for_event(et)
            except Exception as e:
                log.warning("milestone lookup failed for %s (%s)", et, type(e).__name__)
                continue
            if ms:
                by_event[et] = ms[0]
            else:
                self.no_milestone[et] = t

        if self.filter:
            by_event = {et: m for et, m in by_event.items()
                        if any(et.startswith(f) or f.startswith(et) for f in self.filter)}

        # Statuses for all candidates in one go (catches games that started early).
        candidates = {et: m for et, m in by_event.items()
                      if et not in self.games and et not in self.done}
        statuses = await self._statuses([m["id"] for m in candidates.values()])

        window_ms = self.lc["pregame_window_min"] * 60_000
        upcoming = []
        for et, m in candidates.items():
            start = parse_iso_ms(m.get("start_date")) or ts
            status = statuses.get(m["id"], "")
            if status in FINAL_STATUSES:
                self.done[et] = t           # finished before we saw it live; skip
                continue
            if status == "live" or start - ts <= window_ms:
                if ts - start > self.lc["stale_after_hours"] * 3_600_000:
                    continue
                await self._track(et, m, open_events.get(et), status)
            else:
                upcoming.append((start, et))
        self.upcoming = sorted(upcoming)

        # Forget 'done' entries older than a day.
        self.done = {k: v for k, v in self.done.items() if t - v < 86_400_000}
        self._lifecycle()
        self._sync_ws()
        self.last_discovery_mono = time.monotonic()
        log.info("discovery: %d open events, %d milestones, tracking %d, upcoming %d",
                 len(open_events), len(by_event), len(self.games), len(self.upcoming))

    async def _statuses(self, ids: list[str]) -> dict[str, str]:
        out: dict[str, str] = {}
        for i in range(0, len(ids), 20):
            chunk = ids[i:i + 20]
            body = await self.rest.get("/live_data/batch", [("milestone_ids", m) for m in chunk])
            for item in extract_items(body):
                out[item.get("milestone_id")] = str((item.get("details") or {}).get("status") or "")
        return out

    async def _track(self, et: str, milestone: dict, event: dict | None, status: str) -> None:
        if event is None or not event.get("markets"):
            body = await self.rest.event(et)
            event = {**(body.get("event") or {}), "markets": body.get("markets") or []}
        markets = [mk["ticker"] for mk in event.get("markets") or []]
        if not markets:
            log.warning("%s has no markets; skipping for now", et)
            return
        writer = GameWriter(self.out_dir / f"{et}.jsonl")
        g = Game(event_ticker=et, milestone_id=milestone["id"],
                 start_ms=parse_iso_ms(milestone.get("start_date")) or now_ms(),
                 title=event.get("title", ""), markets=markets, writer=writer)
        writer.write("session_start", t=now_ms(), event_ticker=et, milestone_id=g.milestone_id,
                     start_date=milestone.get("start_date"), title=g.title,
                     milestone_details=milestone.get("details"),
                     markets=[{k: mk.get(k) for k in ("ticker", "yes_sub_title", "no_sub_title")}
                              for mk in event.get("markets") or []],
                     market_mode=self.market_mode,
                     config={"score_feed": self.cfg["score_feed"], "market_data": self.md})
        self.games[et] = g
        self.by_milestone[g.milestone_id] = g
        for m in markets:
            self.by_market[m] = g
        log.info("tracking %s (%s) milestone=%s status=%s", et, g.title, g.milestone_id, status or "?")
        self._apply_status(g, status)

    # ---- REST market data (fallback when no API key)

    async def rest_market_loop(self) -> None:
        ob_every = self.md["rest_orderbook_interval_ms"]
        tr_every = self.md["rest_trades_interval_ms"]
        next_ob: dict[str, int] = {}
        next_tr: dict[str, int] = {}
        while True:
            await asyncio.sleep(0.05)
            for g in list(self.games.values()):
                if g.state not in RECORDING:
                    continue
                for m in g.markets:
                    t = now_ms()
                    if t >= next_ob.get(m, 0):
                        next_ob[m] = t + ob_every
                        await self._rest_orderbook(g, m)
                    t = now_ms()
                    if t >= next_tr.get(m, 0):
                        next_tr[m] = t + tr_every
                        await self._rest_trades(g, m)

    async def _rest_orderbook(self, g: Game, m: str) -> None:
        t_send = now_ms()
        try:
            body = await self.rest.orderbook(m)
        except Exception as e:
            log.warning("orderbook %s failed (%s: %s)", m, type(e).__name__, e)
            return
        t_recv = now_ms()
        h = hashlib.sha1(json.dumps(body, sort_keys=True).encode()).hexdigest()
        if g.ob_hash.get(m) != h:
            g.ob_hash[m] = h
            g.writer.write("rest_orderbook", t_send=t_send, t_recv=t_recv, market_ticker=m, book=body)

    async def _rest_trades(self, g: Game, m: str) -> None:
        t_send = now_ms()
        if m not in g.trades_min_ts:
            # Start at the pregame window, not the market's whole history.
            g.trades_min_ts[m] = (g.start_ms - self.lc["pregame_window_min"] * 60_000) // 1000
        try:
            trades = await self.rest.trades(m, g.trades_min_ts[m])
        except Exception as e:
            log.warning("trades %s failed (%s: %s)", m, type(e).__name__, e)
            return
        t_recv = now_ms()
        newest = g.trades_min_ts[m]
        for tr in sorted(trades, key=lambda x: x.get("created_time") or ""):
            tid = tr.get("trade_id")
            if not tid or tid in g.seen_trades:
                continue
            g.seen_trades.add(tid)
            g.writer.write("rest_trade", t_send=t_send, t_recv=t_recv, market_ticker=m, trade=tr)
            ts = parse_iso_ms(tr.get("created_time"))
            if ts:
                newest = max(newest, ts // 1000 - 1)   # API min_ts is seconds; overlap 1s, dedupe by id
        g.trades_min_ts[m] = newest

    # ---- loops

    async def discovery_loop(self) -> None:
        streak = 0
        while True:
            try:
                await self.discover()
                streak = 0
                wait = self.lc["discovery_interval_s"]
            except asyncio.CancelledError:
                raise
            except Exception as e:
                streak += 1
                wait = min(self.lc["discovery_interval_s"], 2 ** streak) * (0.5 + random.random() / 2)
                log.warning("discovery failed (%s: %s); retry in %.0fs", type(e).__name__, e, wait)
            await asyncio.sleep(wait)

    async def lifecycle_loop(self) -> None:
        while True:
            await asyncio.sleep(5)
            self._lifecycle()

    async def heartbeat_loop(self) -> None:
        path = self.log_dir / "heartbeat.log"
        while True:
            await asyncio.sleep(self.lc["heartbeat_interval_s"])
            try:
                self._heartbeat(path)
            except Exception as e:
                log.error("heartbeat failed (%s: %s)", type(e).__name__, e)

    def _check_skew(self) -> int | None:
        """Alert (log error + <log_dir>/ALERT_CLOCK_SKEW.txt) while the machine clock is off Kalshi's.

        A wrong clock breaks signed requests: the websocket was rejected with HTTP 401 for 6 days
        (2026-11-22..28) and nothing noticed. Cleared automatically once the clock is back."""
        skew = self.rest.skew_ms
        if skew is None:
            return None
        if abs(skew) > self.lc.get("max_clock_skew_s", 5) * 1000:
            msg = (f"{datetime.now():%Y-%m-%d %H:%M:%S} machine clock is {skew / 1000:+.0f}s off Kalshi server "
                   f"time. Signed requests (websocket order book/trades) get HTTP 401 and recorded timestamps "
                   f"are shifted. Fix: Windows Settings > Time & language > Date & time > 'Set time "
                   f"automatically' On, then 'Sync now'.\n")
            if not self.skew_alert.exists():
                log.error(msg.strip())
            self.skew_alert.write_text(msg, encoding="utf-8")
        elif self.skew_alert.exists():
            log.info("machine clock back within %.1fs of Kalshi; clearing clock alert", skew / 1000)
            self.skew_alert.unlink(missing_ok=True)
        return skew

    def _heartbeat(self, path: Path) -> None:
        skew = self._check_skew()
        t = now_ms()
        cur = {"rest_req": self.rest.requests, "rest_err": self.rest.errors,
               "rest_429": self.rest.http_429, "ws_msgs": self.ws.msgs if self.ws else 0,
               "errors": self.errors.count}
        delta = {k: cur[k] - self._hb_prev[k] for k in cur}
        self._hb_prev = cur
        states: dict[str, int] = {}
        for g in self.games.values():
            states[g.state] = states.get(g.state, 0) + 1
        nxt = self.upcoming[0] if self.upcoming else None
        line = {
            "t": t,
            "utc": datetime.fromtimestamp(t / 1000, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "uptime_s": int(time.monotonic() - self.started_mono),
            "clock_skew_s": round(skew / 1000, 1) if skew is not None else None,
            "games": states,
            "live": sorted(g.event_ticker for g in self.games.values() if g.state == "live"),
            "upcoming": len(self.upcoming),
            "next_start": (datetime.fromtimestamp(nxt[0] / 1000, timezone.utc)
                           .strftime("%Y-%m-%dT%H:%M:%SZ") + " " + nxt[1]) if nxt else None,
            "last_discovery_age_s": (int(time.monotonic() - self.last_discovery_mono)
                                     if self.last_discovery_mono is not None else None),
            "live_data": {**self.feed.stats.snapshot_and_reset(),
                          "interval_ms": round(self.feed.interval_ms)},
            "market_mode": self.market_mode,
            "ws": ({"connected": self.ws.connected, "msgs": delta["ws_msgs"],
                    "reconnects": self.ws.reconnects, "seq_gaps": self.ws.seq_gaps}
                   if self.ws else None),
            "rest": {"requests": delta["rest_req"], "errors": delta["rest_err"], "http_429": delta["rest_429"]},
            "warnings_errors": delta["errors"],
            "last_error": self.errors.last if delta["errors"] else "",
        }
        path.parent.mkdir(parents=True, exist_ok=True)
        with open(path, "a", encoding="utf-8") as f:
            f.write(json.dumps(line, separators=(",", ":")) + "\n")

    async def run(self) -> None:
        tasks = {
            "discovery": self.discovery_loop,
            "live_data": self.feed.run,
            "lifecycle": self.lifecycle_loop,
            "heartbeat": self.heartbeat_loop,
        }
        if self.ws:
            tasks["ws"] = self.ws.run
        else:
            tasks["rest_market"] = self.rest_market_loop
        try:
            await asyncio.gather(*(supervise(name, fn) for name, fn in tasks.items()))
        finally:
            for g in list(self.games.values()):
                g.writer.close()
            await self.feed_http.aclose()
            await self.rest_http.aclose()


async def supervise(name: str, fn) -> None:
    """Restart a loop forever if it ever raises."""
    streak = 0
    while True:
        try:
            await fn()
            log.error("task %s returned unexpectedly; restarting", name)
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("task %s crashed; restarting", name)
        streak += 1
        await asyncio.sleep(min(60, 2 ** min(streak, 6)))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ticker", action="append", default=[],
                    help="only record this event ticker (repeatable); default: whole series")
    ap.add_argument("--no-console", action="store_true",
                    help="log to files only")
    args = ap.parse_args()

    streak = 0
    while True:
        try:
            cfg = load_config()
            errors = setup_logging(ROOT / cfg["logger"]["log_dir"], console_output=not args.no_console)
            log.info("logger starting (filter=%s)", args.ticker or "none")
            asyncio.run(Logger(cfg, load_env(), args.ticker, errors).run())
            streak = 0
        except KeyboardInterrupt:
            log.info("stopped by user")
            return
        except Exception:
            streak += 1
            logging.getLogger("logger").exception("logger crashed; restarting")
        time.sleep(min(60, 2 ** min(streak, 6)))


if __name__ == "__main__":
    main()
