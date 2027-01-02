"""Publish a live snapshot of paper trading to the website (POST to publish.url, once every publish.interval_s).

Reads the paper trader's output (status.json, trades.jsonl, games/) read-only and builds a small JSON snapshot:
summary and chance-of-an-edge statistics, the cumulative P&L, recent trades, today's games, and a price chart
for each live game. Only named fields are copied: no model parameters, thresholds or per-trade model values.

The website's /api/live accepts it only with the PUBLISH_TOKEN from this repo's .env (gitignored).

Run: python -m ebball.paper.publish            (forever; stop with <logger.log_dir>/STOP_PUBLISH)
     python -m ebball.paper.publish --once     (one snapshot; --dry-run prints its size instead of sending)
"""

from __future__ import annotations

import argparse
import json
import logging
import re
import socket
import time
import urllib.error
import urllib.request
from logging.handlers import RotatingFileHandler
from pathlib import Path

from ebball.backtest.edge import edge_stats, load_trades
from ebball.util import ROOT, load_config, load_env, now_ms

log = logging.getLogger("publish")
SHORT = re.compile(r"^(?:.* )?(\S+ \(.*\))$")


def short(name: str | None) -> str:
    """'Los Angeles Lakers (IceKimi)' -> 'Lakers (IceKimi)'."""
    if not name:
        return ""
    m = SHORT.match(name)
    return m.group(1) if m else name


def _r(x, n: int = 4):
    return None if x is None else round(x, n)


def _read_json(path: Path) -> dict | None:
    for _ in range(3):                       # the trader rewrites status.json every second
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return None
        except (PermissionError, json.JSONDecodeError):
            time.sleep(0.05)
    return None


def _game_chart(path: Path, window_s: int, step_s: int, now: int) -> dict | None:
    """Market mid and model P(home) over the last window_s, one point every step_s."""
    if not path.exists():
        return None
    rows = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            try:
                r = json.loads(line)
            except json.JSONDecodeError:
                continue                     # a partial last line
            if r.get("kind") != "meta" and r.get("t", 0) >= now - window_s * 1000:
                rows.append(r)
    out, last = {"t": [], "m": [], "p": [], "h": [], "a": []}, None
    for r in rows:
        if last is not None and r["t"] - last < step_s * 1000:
            continue
        last = r["t"]
        out["t"].append(r["t"])
        out["m"].append(_r(r.get("m"), 3))
        out["p"].append(_r(r.get("p"), 3))
        out["h"].append(r.get("h"))
        out["a"].append(r.get("a"))
    return out if out["t"] else None


def build_snapshot(cfg: dict, now: int | None = None) -> dict:
    now = now or now_ms()
    P, rule = cfg["publish"], cfg["paper"]["primary"]
    st = _read_json(Path(P["status"])) or {}
    all_tr = load_trades(Path(P["trades"]), rule)
    done = sorted((t for t in all_tr if t["settled"]), key=lambda t: t["t_settle"])
    e = edge_stats(done, prior_sd_c=cfg.get("dashboard", {}).get("prior_sd_c", 3), thresholds_c=(1, 3, 5), min_trades=10)
    summary = {"n": e["n"], "open": sum(not t["settled"] for t in all_tr),
               "total_usd": round(sum(t["pnl_usd"] for t in done), 2), "prior_sd_c": e["prior_sd"] * 100}
    if e.get("p") is not None:
        summary.update({"mean_c": round(e["mean"] * 100, 2), "ci90_c": [round(x * 100, 2) for x in e["ci90"]],
                        "p": round(e["p"], 4), "p_prior": round(e["p_prior"], 4),
                        "above": [{"c": round(a["c"] * 100), "p": round(a["p"], 4)} for a in e["above"]],
                        "win_rate": _r(e["win_rate"]), "avg_px": _r(e["avg_px"])})
    eq, c = [], 0.0
    for t in done:
        c += t["pnl"] * 100
        eq.append(round(c, 1))
    trades = [{"t": t["t"], "ts": t.get("t_settle"), "game": f"{short(t.get('away'))} vs {short(t.get('home'))}",
               "team": short(t.get("team")), "side": t.get("side"), "px": t.get("px"), "fee": t.get("fee"),
               "n": t.get("n"), "win": t.get("win"), "pnl": _r(t.get("pnl"))}
              for t in sorted(all_tr, key=lambda t: t["t"])[-P["recent_trades"]:]]
    games, charts = [], {}
    for g in st.get("games", []):
        ent = (g.get("entries") or {}).get(rule)
        games.append({"event": g.get("event"), "away": short(g.get("away")), "home": short(g.get("home")),
                      "start": g.get("start_date"), "state": g.get("state"), "joined_late": bool(g.get("late")),
                      "a": g.get("a"), "h": g.get("h"), "q": g.get("q"), "g": _r(g.get("g"), 1),
                      "m": _r(g.get("m"), 3), "p": _r(g.get("p"), 3),
                      "entry": None if not ent else {"t": ent.get("t"), "side": ent.get("side"),
                                                      "team": short(ent.get("team")), "px": ent.get("px")}})
        if g.get("state") == "live" and g.get("event"):
            ch = _game_chart(Path(P["games_dir"]) / f"{g['event']}.jsonl", P["chart_window_s"], P["chart_step_s"], now)
            if ch:
                charts[g["event"]] = ch
    return {"v": 1, "t": now, "rule": rule,
            "trader": {"t": st.get("t"), "started": st.get("started")},
            "summary": summary,
            "edge_series": {"k": [s["k"] for s in e["series"]], "p": [round(s["p"], 4) for s in e["series"]],
                            "pp": [round(s["p_prior"], 4) for s in e["series"]]},
            "equity_c": eq, "trades": trades, "games": games, "charts": charts}


def single_instance(port: int) -> socket.socket | None:
    """Hold a localhost port as a lock: None if another publisher already holds it (auto-start + manual start)."""
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
        s.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
    try:
        s.bind(("127.0.0.1", port))
    except OSError:
        s.close()
        return None
    return s


def post(url: str, token: str, snap: dict, timeout: float = 15) -> int:
    body = json.dumps(snap, separators=(",", ":")).encode()
    req = urllib.request.Request(url, data=body, method="POST", headers={
        "Content-Type": "application/json", "Authorization": f"Bearer {token}", "User-Agent": "ebball-publish"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--once", action="store_true", help="send one snapshot and exit")
    ap.add_argument("--dry-run", action="store_true", help="build a snapshot and print its size; send nothing")
    args = ap.parse_args()
    cfg = load_config()
    P = cfg["publish"]
    if args.dry_run:
        s = build_snapshot(cfg)
        print(f"{len(json.dumps(s, separators=(',', ':')))} bytes; {s['summary']['n']} settled trades, "
              f"{len(s['games'])} games, {len(s['charts'])} live charts")
        return 0
    token = load_env().get("PUBLISH_TOKEN")
    if not token:
        raise SystemExit("PUBLISH_TOKEN is not set in .env")
    lock = None if args.once else single_instance(P["lock_port"])
    if not args.once and lock is None:
        print("another publisher is already running; exiting")
        return 0
    log_dir = ROOT / cfg["logger"]["log_dir"]
    log_dir.mkdir(parents=True, exist_ok=True)
    h = RotatingFileHandler(log_dir / "publish.log", maxBytes=2_000_000, backupCount=2, encoding="utf-8")
    h.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
    logging.basicConfig(level=logging.INFO, handlers=[h, logging.StreamHandler()] if args.once else [h])
    stop = log_dir / "STOP_PUBLISH"
    fails = 0
    while not stop.exists():
        t0 = time.monotonic()
        try:
            code = post(P["url"], token, build_snapshot(cfg))
            if fails:
                log.info("publish ok again (HTTP %s) after %d failures", code, fails)
            fails = 0
        except (urllib.error.URLError, OSError, ValueError) as e:
            fails += 1
            log.warning("publish failed (%s: %s)", type(e).__name__, str(e)[:200])
        if args.once:
            return 0 if not fails else 1
        wait = P["interval_s"] * (1 if not fails else min(10, 2 ** min(fails, 4)) / 2 + 0.5)
        time.sleep(max(1.0, wait - (time.monotonic() - t0)))
    log.info("publisher exiting (STOP_PUBLISH)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
