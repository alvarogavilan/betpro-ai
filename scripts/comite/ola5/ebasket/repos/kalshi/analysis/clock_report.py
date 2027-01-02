"""Clock coverage report: how good is the stream-OCR game clock?

Coverage (share of 10 s feed-time samples with a clock), stream delay by site and its stability within a
connection for both anchor kinds, as-of error vs. hindsight late in games, how far the old period-start
estimate of real time left was from the truth, and the buzzer -> `closed` lag.
Per-game rows go to work_dir.

Usage: python -m analysis.clock_report [--since ISO] [--until ISO]
"""

from __future__ import annotations

import argparse
import json
import statistics
import time
from collections import Counter, defaultdict

from ebball.clock.game_time import GameClock
from ebball.clock.join import SAMPLE_MS, build_clocks, select_games
from ebball.data import market
from ebball.data.games import Game
from ebball.config import assert_writable
from ebball.util import load_config


def _pct(xs: list[float], q: float) -> float:
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(q * len(xs)))] if xs else float("nan")


def _dist(xs: list[float], fmt: str = "{:+.1f}") -> str:
    if not xs:
        return "n/a"
    return (f"n={len(xs)}  p5 {fmt.format(_pct(xs, .05))}  p50 {fmt.format(_pct(xs, .5))}  "
            f"p95 {fmt.format(_pct(xs, .95))}")


def game_row(g: Game, clk: GameClock, old_model, late_g: float, late_real_s: float) -> dict:
    """Per-game coverage and errors on 10 s feed-time samples from Q1 to the buzzer."""
    buzz = clk.buzzer()
    end = buzz if buzz is not None else (g.t_end - 26_000 if g.t_end else None)
    row = {"event": g.event, "start_date": g.start_date, "buzzer_to_closed_s":
           round((g.t_end - buzz) / 1000, 1) if buzz is not None and g.t_end else None,
           "unmapped": clk.unmapped, "points": len(clk.pts)}
    if end is None:
        return row
    n = {"all": 0, "q4": 0}
    got_h = {"all": 0, "q4": 0}
    got_a = {"all": 0, "q4": 0}
    asof_err, old_err, n_late, got_late = [], [], 0, 0
    for t in range(g.period_starts[1], int(end), SAMPLE_MS):
        pa = market.period_at(g, t)
        if pa is None:
            continue
        h, a = clk.hindsight(t), clk.as_of(t)
        for k in ("all", "q4") if pa[0] >= 4 else ("all",):
            n[k] += 1
            got_h[k] += h is not None
            got_a[k] += a is not None
        if pa[0] >= 4 and buzz is not None and end - t <= late_real_s * 1000:   # late real time
            n_late += 1
            got_late += a is not None
        if h is not None and pa[0] >= 4 and h <= late_g:
            if a is not None:
                asof_err.append(a - h)
            if buzz is not None:
                old_err.append(old_model.time_remaining(*pa) - (buzz - t) / 1000)
    row.update({f"cov_{k}": round(got_h[k] / n[k], 3) if n[k] else None for k in n})
    row.update({f"cov_asof_{k}": round(got_a[k] / n[k], 3) if n[k] else None for k in n})
    row["cov_asof_late"] = round(got_late / n_late, 3) if n_late else None
    row["asof_err"] = [round(x, 1) for x in asof_err]
    row["old_err"] = [round(x, 1) for x in old_err]
    return row


def main() -> int:
    cfg_all = load_config(require_signal=True)
    c = cfg_all["clock_ocr"]
    ap = argparse.ArgumentParser()
    ap.add_argument("--since", default=c["join"]["since"])
    ap.add_argument("--until")
    ap.add_argument("--out", default="data/derived/clock_games.jsonl")
    args = ap.parse_args()

    t0 = time.time()
    games = select_games(cfg_all, args.since, args.until)
    print(f"games: {len(games)} (scheduled {args.since} .. {args.until or 'now'}, excluded windows removed)"
          f"  [{time.time() - t0:.0f}s]")
    clocks, chan_of, glitches, anc, delays, site_of = build_clocks(cfg_all, games)
    print(f"clocks built  [{time.time() - t0:.0f}s]")

    from analysis.legacy.v2 import frozen
    old_model, _ = frozen(cfg_all["pricing_v2"])

    print("\n== Stream delay (s): anchors per kind; spread = anchor minus its connection's median")
    for k, a in anc.items():
        by_conn = defaultdict(list)
        for _, conn, d in a:
            by_conn[conn].append(d)
        resid = [d - statistics.median(v) for v in by_conn.values() if len(v) >= 3 for d in v]
        by_site = defaultdict(list)
        for _, conn, d in a:
            by_site[site_of.get(conn, "?")].append(d)
        print(f"  {k:6s}: {len(a)} anchors, {len(by_conn)} connections; spread {_dist(resid)}")
        for s, v in sorted(by_site.items()):
            print(f"          {s:16s} {_dist(v, '{:.1f}')}")

    rows = []
    status = Counter()
    for g in games:
        if chan_of.get(g.event) is None:
            status["no channel map"] += 1
            continue
        clk = clocks.get(g.event)
        if clk is None or not clk.pts:
            status["no clock readings"] += 1
            continue
        status["joined"] += 1
        r = game_row(g, clk, old_model, cfg_all["pricing_v3"]["late_g_s"], cfg_all["pricing_v3"]["fine_g_s"])
        r["channel"], r["glitches"] = chan_of[g.event], glitches.get(g.event, 0)
        rows.append(r)
    print(f"\n== Games: {dict(status)}")

    def col(k):
        return [r[k] for r in rows if r.get(k) is not None]

    print("\n== Coverage (share of 10 s samples with a clock; Q1 start to buzzer)")
    for k in ("cov_all", "cov_q4", "cov_asof_all", "cov_asof_q4", "cov_asof_late"):
        v = col(k)
        print(f"  {k:14s} {_dist(v, '{:.0%}')}  games < 80%: {sum(x < .8 for x in v)}")
    print(f"  glitches dropped per game: {_dist(col('glitches'), '{:.0f}')}; "
          f"readings in unmapped segments per game: {_dist(col('unmapped'), '{:.0f}')}")

    ae = [x for r in rows for x in r.get("asof_err", [])]
    oe = [x for r in rows for x in r.get("old_err", [])]
    print("\n== Q4, late window of game clock (hindsight)")
    print(f"  as-of minus hindsight game-s:              {_dist(ae)}   |err| p90 {_pct([abs(x) for x in ae], .9):.1f}")
    print(f"  old estimate minus real time to buzzer, s: {_dist(oe)}   |err| p90 {_pct([abs(x) for x in oe], .9):.1f}")
    print(f"\n== Buzzer -> status closed (s): {_dist(col('buzzer_to_closed_s'), '{:.0f}')}")

    out = assert_writable(args.out, cfg_all)
    out.parent.mkdir(parents=True, exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps({k: v for k, v in r.items() if k not in ("asof_err", "old_err")}) + "\n")
    print(f"\nper-game rows: {out}  [{time.time() - t0:.0f}s]")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
