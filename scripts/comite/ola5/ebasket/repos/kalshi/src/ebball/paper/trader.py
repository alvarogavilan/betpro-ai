"""Paper trader: the entry rule on live games. Places no orders and never talks to Kalshi.

It reads what the collector (analysis.raw_dir) and the clock reader (clock_ocr.join.clock_dir) write, as they write
it, read-only, so it adds no API load and sees the same data the backtest was built from. Every tick_s:
  1. new lines of each game file -> the same Game the backtest builds (ebball.data.games.GameParser)
  2. as-of game clock for each live game (ebball.paper.live_clock)
  3. one row per game: score, clock, market home probability (mids), best buy price and size per side,
     model P(home)
  4. Q4/OT with as-of game seconds left in (0, fine_g_s]: each rule in paper.rules steps its EntryRule
     (ebball.strategy.rule, the backtest's rule). A rule's first entry in a game is a paper buy of
     order_contracts at the ask, held to the end
  5. a finished game (status closed) settles its entries on the feed's final score
A game first seen after its Q4 started (trader started or restarted late) is charted but not traded, so every
paper trade had the whole decision window under the rule.

Outputs in paper.out_dir (under work_dir; the dashboard only reads them):
  trades.jsonl          entry and settle records, append-only
  games/<event>.jsonl   a meta line, then one row per second
  status.json           rewritten every tick; its age is the heartbeat

Run: python -m ebball.paper.trader. Stop: create <logger.log_dir>/STOP_PAPER.
"""

from __future__ import annotations

import argparse
import json
import logging
import os
import sys
import time
from collections import deque
from logging.handlers import RotatingFileHandler
from pathlib import Path

from ebball.data import market
from ebball.strategy.fills import buy
from ebball.clock.join import load_meta
from ebball.data.games import Game, GameParser
from ebball.model.guard import MoveGuard
from ebball.model.winprob import ClockModel
from ebball.clock.game_time import GameClock
from ebball.paper.live_clock import FileTail, LiveClock
from ebball.strategy.rule import EntryRule
from ebball.util import ROOT, load_config, now_ms

log = logging.getLogger("paper")


def _r(x: float | None, n: int = 4) -> float | None:
    return None if x is None else round(x, n)


def make_rules(pc: dict, p0: float) -> dict[str, EntryRule]:
    m = ClockModel(**pc["model"])
    out = {}
    for name, r in pc["rules"].items():
        r = r or {}
        guard = MoveGuard(r["guard_window_s"], r["guard_threshold_c"] / 100) if r.get("guard_window_s") else None
        out[name] = EntryRule(m, p0, pc["ev_min_c"] / 100, pc["order_contracts"], pc["taker_fee_rate"],
                              pc["late_g_s"], guard)
    return out


def settle_record(e: dict, g: Game, t: int) -> dict | None:
    """Settle an entry on the game's final score (None if the game has no final yet)."""
    y = market.outcome(g)
    if y is None:
        return None
    win = y if e["side"] == "home" else 1 - y
    pnl = win - e["px"] - e["fee"]
    px1, sz1 = buy(g, e["t"] + 1000, e["side"]) if g.series else (None, None)
    return {"kind": "settle", "rule": e["rule"], "event": e["event"], "t": t, "y": y, "win": win,
            "pnl": round(pnl, 4), "pnl_usd": round(pnl * e["n"], 2), "final_h": g.scores[-1]["home"],
            "final_a": g.scores[-1]["away"], "px_1s": px1, "sz_1s": sz1}


class Ledger:
    """trades.jsonl: entry and settle records, append-only. Read back on start (restarts keep one entry
    per game per rule, and settle what was left open)."""

    def __init__(self, path: Path):
        self.path = path
        self.entries: dict[tuple[str, str], dict] = {}
        self.settled: set[tuple[str, str]] = set()
        if path.exists():
            for line in path.read_text(encoding="utf-8").splitlines():
                try:
                    r = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if r.get("kind") == "entry":
                    self.entries[(r["rule"], r["event"])] = r
                elif r.get("kind") == "settle":
                    self.settled.add((r["rule"], r["event"]))

    def write(self, rec: dict) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with open(self.path, "a", encoding="utf-8") as f:
            f.write(json.dumps(rec, separators=(",", ":")) + "\n")
        key = (rec["rule"], rec["event"])
        if rec["kind"] == "entry":
            self.entries[key] = rec
        elif rec["kind"] == "settle":
            self.settled.add(key)

    def open_entries(self, event: str | None = None) -> list[dict]:
        return [e for k, e in self.entries.items() if k not in self.settled and (event is None or k[1] == event)]


class Tracked:
    """One game being watched: its file, parsed state, rules and chart file."""

    def __init__(self, path: Path):
        self.path = path
        self.parser = GameParser(path)
        self.tail = FileTail(path)
        self.rules: dict[str, EntryRule] | None = None
        self.p0: float | None = None
        self.late = False
        self.clock: GameClock | None = None
        self.series = None             # open chart file
        self.last_row: dict = {}

    @property
    def g(self) -> Game:
        return self.parser.g

    def read(self) -> None:
        for line in self.tail.read():
            self.parser.line(line)


def _last_row_t(path: Path) -> int | None:
    if not path.exists():
        return None
    with open(path, "rb") as f:
        f.seek(0, 2)
        f.seek(max(0, f.tell() - 4096))
        lines = [x for x in f.read().split(b"\n") if x.strip()]
    for x in reversed(lines):
        try:
            r = json.loads(x)
        except json.JSONDecodeError:
            continue
        if "t" in r and r.get("kind") != "meta":
            return r["t"]
    return None


class PaperTrader:
    def __init__(self, cfg: dict, now: int | None = None):
        self.cfg, self.pc = cfg, cfg["paper"]
        now = now or now_ms()
        self.started = now
        self.raw = ROOT / cfg["analysis"]["raw_dir"]
        self.out = ROOT / self.pc["out_dir"]
        (self.out / "games").mkdir(parents=True, exist_ok=True)
        self.ledger = Ledger(self.out / "trades.jsonl")
        self.model = ClockModel(**self.pc["model"])
        self.tracked: dict[str, Tracked] = {}
        self.done: set[str] = set()
        self.recent: deque = deque(maxlen=40)
        self.last_scan = 0
        log.info("loading clock files and recent games for stream delays")
        self.clock = LiveClock(cfg, now, self.pc["seed_hours"], self.raw)
        self._settle_leftovers(now)
        log.info("ready: %d open entries, rules %s", len(self.ledger.open_entries()), list(self.pc["rules"]))

    # ---- games

    def _settle_leftovers(self, now: int) -> None:
        """Entries left open by an earlier run whose game has finished since."""
        from ebball.data.games import load_game
        for ev in {e["event"] for e in self.ledger.open_entries()}:
            p = self.raw / f"{ev}.jsonl"
            if not p.exists() or load_meta(p).t_end is None:
                continue
            g = load_game(p)
            for e in self.ledger.open_entries(ev):
                rec = settle_record(e, g, now)
                if rec:
                    self.ledger.write(rec)
                    log.info("settled %s %s (left open by an earlier run): %+.1fc", e["rule"], ev, rec["pnl"] * 100)

    def discover(self, now: int) -> None:
        lo = now - self.pc["active_min"] * 60_000
        for G in list(self.tracked.values()):          # e.g. a game that never went live
            try:
                if G.path.stat().st_mtime * 1000 < lo:
                    self._finish(G)
            except FileNotFoundError:
                self._finish(G)
        for p in self.raw.glob("KX*.jsonl"):
            ev = p.stem
            if ev in self.tracked or ev in self.done:
                continue
            try:
                if p.stat().st_mtime * 1000 < lo:
                    continue
            except FileNotFoundError:
                continue
            G = Tracked(p)
            G.read()
            g = G.g
            if g.t_end is not None and now - g.t_end > self.pc["linger_s"] * 1000:
                for e in self.ledger.open_entries(ev):
                    rec = settle_record(e, g, now)
                    if rec:
                        self.ledger.write(rec)
                self.done.add(ev)
                continue
            G.late = 4 in g.period_starts
            self.tracked[ev] = G
            log.info("tracking %s (%s)%s", ev, g.title, "  [joined in Q4: chart only]" if G.late else "")

    def _finish(self, G: Tracked) -> None:
        ev = G.g.event or G.path.stem
        if G.series:
            G.series.close()
        self.tracked.pop(G.path.stem, None)
        self.done.add(G.path.stem)
        self.recent.append(ev)
        log.info("done with %s", ev)

    # ---- one tick

    def tick(self, now: int) -> None:
        if now - self.last_scan >= self.pc["scan_s"] * 1000:
            self.last_scan = now
            self.discover(now)
        for G in self.tracked.values():
            G.read()
        self.clock.poll(now)
        live = [G.g for G in self.tracked.values() if 1 in G.g.period_starts
                and (G.g.t_end is None or now - G.g.t_end < self.pc["linger_s"] * 1000)]
        clocks = self.clock.update(live, now)
        for G in list(self.tracked.values()):
            G.clock = clocks.get(G.g.event, G.clock)
            try:
                self.step_game(G, now)
            except Exception:
                log.exception("game %s failed this tick", G.path.stem)
        self.write_status(now)

    def _row(self, G: Tracked, t: int) -> dict:
        g = G.g
        h, a = market.score_at(g, t)
        mkt = market.home_prob(g, t)
        bh, sh = buy(g, t, "home")
        ba, sa = buy(g, t, "away")
        st = G.clock.state_as_of(t) if G.clock else None
        q, gl = st if st else (None, None)
        p = self.model.p_home(h - a, gl, self.model.z0(G.p0)) if st and G.p0 is not None else None
        return {"t": t, "q": q, "g": _r(gl, 1), "h": h, "a": a, "m": _r(mkt), "bh": bh, "sh": sh, "ba": ba,
                "sa": sa, "p": _r(p)}

    def _open_series(self, G: Tracked, now: int) -> None:
        g = G.g
        path = self.out / "games" / f"{G.path.stem}.jsonl"
        last = _last_row_t(path)
        new = not path.exists()
        G.series = open(path, "a", encoding="utf-8")
        if new:
            G.series.write(json.dumps({"kind": "meta", "event": g.event, "title": g.title, "home": g.names.get("home"),
                                       "away": g.names.get("away"), "start_date": g.start_date}) + "\n")
        first = min((s.t[0] for s in g.series.values() if s.t), default=now)
        start = max(first, now - 3 * 3_600_000) if last is None else last + 1000
        for t in range(start, now - 500, 1000):        # backfill the chart (no decisions)
            G.series.write(json.dumps(self._row(G, t), separators=(",", ":")) + "\n")

    def step_game(self, G: Tracked, now: int) -> None:
        g, pc, ev = G.g, self.pc, G.path.stem
        if G.p0 is None and (1 in g.period_starts or any(to == "live" for _, to in g.states)):
            G.p0 = market.pregame_p(g)
            if G.p0 is not None:
                G.rules = make_rules(pc, G.p0)
                log.info("%s live: pregame home prob %.3f", ev, G.p0)
        if G.series is None:
            self._open_series(G, now)
        row = self._row(G, now)
        q, gl = row["q"], row["g"]
        if (G.rules and not G.late and g.t_end is None and q is not None and q >= 4
                and 0 < gl <= pc["fine_g_s"]):
            for name, rule in G.rules.items():
                if (name, ev) in self.ledger.entries:
                    continue
                nb = len(rule.blocked)
                e = rule.step(now, gl, row["h"] - row["a"], row["m"], row["bh"], row["sh"], row["ba"], row["sa"])
                if len(rule.blocked) > nb and name == pc["primary"]:
                    row["blk"] = rule.blocked[-1]["side"]
                if e:
                    rec = {"kind": "entry", "rule": name, "event": ev, "title": g.title,
                           "home": g.names.get("home"), "away": g.names.get("away"), "side": e["side"],
                           "team": g.names.get(e["side"]), "t": now, "px": e["px"], "sz": e["sz"],
                           "fee": round(e["fee"], 4), "n": pc["order_contracts"], "p": _r(e["p"]),
                           "ev": _r(e["ev"]), "u": _r(e["u"]), "q": q, "g": gl, "h": row["h"], "a": row["a"],
                           "mkt": row["m"]}
                    self.ledger.write(rec)
                    log.info("PAPER BUY [%s] %s: %d x %s @ %.0fc (model %.0f%%, EV %+.1fc) Q%d %.0fs left %d-%d",
                             name, ev, rec["n"], rec["team"], e["px"] * 100, e["p"] * 100, e["ev"] * 100, q, gl,
                             row["h"], row["a"])
        G.series.write(json.dumps(row, separators=(",", ":")) + "\n")
        G.series.flush()
        G.last_row = row
        if g.t_end is not None:
            for e in self.ledger.open_entries(ev):
                rec = settle_record(e, g, now)
                if rec:
                    self.ledger.write(rec)
                    log.info("SETTLED [%s] %s: %s %s, %+.1fc/contract ($%+.2f)", e["rule"], ev, e["team"],
                             "won" if rec["win"] else "lost", rec["pnl"] * 100, rec["pnl_usd"])
            if now - g.t_end > pc["linger_s"] * 1000:
                self._finish(G)

    # ---- status (heartbeat)

    def write_status(self, now: int) -> None:
        games = []
        for ev, G in self.tracked.items():
            g, r = G.g, G.last_row
            state = "final" if g.t_end is not None else "live" if 1 in g.period_starts else "pregame"
            games.append({"event": ev, "title": g.title, "home": g.names.get("home"), "away": g.names.get("away"),
                          "start_date": g.start_date, "state": state, "late": G.late, "p0": _r(G.p0),
                          **{k: r.get(k) for k in ("h", "a", "q", "g", "m", "p", "bh", "ba")},
                          "entries": {n: self.ledger.entries.get((n, ev)) for n in self.pc["rules"]}})
        st = {"t": now, "started": self.started, "pid": os.getpid(), "primary": self.pc["primary"],
              "rules": self.pc["rules"], "model": self.pc["model"], "ev_min_c": self.pc["ev_min_c"],
              "n": self.pc["order_contracts"], "late_g_s": self.pc["late_g_s"], "games": games,
              "recent": list(self.recent)}
        path = self.out / "status.json"
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(st), encoding="utf-8")
        for _ in range(3):
            try:
                os.replace(tmp, path)
                return
            except PermissionError:          # the dashboard has it open (Windows); try again
                time.sleep(0.05)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--ticks", type=int, default=0, help="stop after this many ticks (testing)")
    args = ap.parse_args()
    cfg = load_config(require_signal=True)
    pc = cfg["paper"]
    log_dir = ROOT / cfg["logger"]["log_dir"]
    log_dir.mkdir(parents=True, exist_ok=True)
    h = RotatingFileHandler(log_dir / "paper.log", maxBytes=5_000_000, backupCount=3, encoding="utf-8")
    h.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
    handlers = [h] + ([logging.StreamHandler()] if sys.stderr and sys.stderr.isatty() else [])
    logging.basicConfig(level=logging.INFO, handlers=handlers)
    stop = log_dir / "STOP_PAPER"
    trader = PaperTrader(cfg)
    tick_ms, n = int(pc["tick_s"] * 1000), 0
    while not stop.exists():
        t0 = now_ms()
        try:
            trader.tick(t0)
        except Exception:
            log.exception("tick failed")
        n += 1
        if args.ticks and n >= args.ticks:
            break
        time.sleep(max(0.0, (t0 + tick_ms - now_ms()) / 1000))
    log.info("paper trader exiting%s", " (STOP_PAPER)" if stop.exists() else "")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
