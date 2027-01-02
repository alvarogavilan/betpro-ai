"""Score latency (failed idea): how fast do the books reprice after a score, relative to our score feed?

Per score event x market, "toward the scorer" means the scoring team's YES price going up or the other team's
going down. Lag = first time the mid / the stale side moves >= move_threshold_c toward the scorer, relative to
our receive time of the score. Negative = the market moved before we saw the score. Also: event study of the
mid around scores, taker flow by 1 s bin, time-weighted spreads pregame vs. live.

Usage: python -m analysis.legacy.latency [--mode ws] [FILE ...] [--json out.json]
"""

from __future__ import annotations

import argparse
import bisect
import json
import statistics
import sys
from pathlib import Path

from ebball.data.games import Game, load_game
from ebball.config import assert_writable
from ebball.util import ROOT, load_config


def _sign(g: Game, ticker: str, team: str) -> int:
    return 1 if g.side.get(ticker) == team else -1


def score_obs(g: Game, cfg: dict) -> list[dict]:
    """One row per (isolated live score event, market)."""
    thr = cfg["move_threshold_c"] / 100
    rows = []
    prev_t = None
    for s in g.scores:
        t0 = s["t_recv"]
        isolated = prev_t is None or t0 - prev_t >= cfg["isolate_s"] * 1000
        prev_t = t0
        if not isolated or g.state_at(t0) != "live" or not s.get("points"):
            continue
        for tk, ser in g.series.items():
            if tk not in g.side:
                continue
            sg = _sign(g, tk, s["team"])
            t_ref = t0 - int(cfg["pre_ref_s"] * 1000)
            ref_b, ref_a = ser.at(t_ref)
            ref_mid = ser.mid_at(t_ref)
            if ref_mid is None:
                continue
            lo = t0 - int(cfg["search_before_s"] * 1000)
            hi = t0 + int(cfg["search_after_s"] * 1000)
            mid_lag = stale_lag = None
            i = bisect.bisect_right(ser.t, lo)
            while i < len(ser.t) and ser.t[i] <= hi and (mid_lag is None or stale_lag is None):
                b, a = ser.bid[i], ser.ask[i]
                if mid_lag is None and b is not None and a is not None and sg * ((b + a) / 2 - ref_mid) >= thr - 1e-9:
                    mid_lag = ser.t[i] - t0
                if stale_lag is None:
                    # scorer's market: ask lifts; other market: bid drops (or the level vanishes)
                    if sg > 0 and ref_a is not None and (a is None or a - ref_a >= thr - 1e-9):
                        stale_lag = ser.t[i] - t0
                    if sg < 0 and ref_b is not None and (b is None or ref_b - b >= thr - 1e-9):
                        stale_lag = ser.t[i] - t0
                i += 1
            rows.append({
                "event": g.event, "market": tk, "t_recv": t0, "team": s["team"], "points": s["points"],
                "home": s["home"], "away": s["away"], "period": s.get("period"), "sign": sg,
                "poll_gap_ms": (t0 - s["t_prev_recv"]) if s.get("t_prev_recv") else None,
                "ref_mid": ref_mid, "mid_lag_ms": mid_lag, "stale_lag_ms": stale_lag,
                "study": {str(o): (None if (m := ser.mid_at(t0 + int(o * 1000))) is None
                                   else round(sg * (m - ref_mid) * 100, 2))
                          for o in cfg["study_offsets_s"]},
            })
    return rows


def trade_flow(g: Game, cfg: dict) -> dict:
    """Taker volume toward/against the scorer in 1 s bins around isolated live scores,
    plus the live baseline (contracts/s, either direction, per market)."""
    lo_s, hi_s = cfg["trade_bins_s"]
    bins = {b: [0.0, 0.0] for b in range(lo_s, hi_s)}
    n = 0
    live_ts = [t for t, *_ in g.trades.values() if g.state_at(t) == "live"]
    prev_t = None
    for s in g.scores:
        t0 = s["t_recv"]
        isolated = prev_t is None or t0 - prev_t >= cfg["isolate_s"] * 1000
        prev_t = t0
        if not isolated or g.state_at(t0) != "live" or not s.get("points"):
            continue
        n += 1
        for t, tk, taker, cnt in g.trades.values():
            if tk not in g.side:
                continue
            b = (t - t0) // 1000
            if lo_s <= b < hi_s:
                toward = (taker == "yes") == (_sign(g, tk, s["team"]) > 0)
                bins[b][0 if toward else 1] += cnt
    live_vol = sum(c for t, tk, _, c in g.trades.values() if g.state_at(t) == "live")
    live_span_s = ((max(live_ts) - min(live_ts)) / 1000) if len(live_ts) > 1 else 0
    return {"events": n, "bins": bins,
            "baseline_per_s": (live_vol / live_span_s) if live_span_s else None}


def spreads(g: Game, cfg: dict) -> dict[str, list[float]]:
    step = int(cfg["spread_sample_s"] * 1000)
    out: dict[str, list[float]] = {}
    for tk, ser in g.series.items():
        if len(ser.t) < 2:
            continue
        for t in range(ser.t[0], ser.t[-1], step):
            b, a = ser.at(t)
            if b is not None and a is not None:
                out.setdefault(g.state_at(t), []).append(round((a - b) * 100, 2))
    return out


def _q(xs: list[float], q: float) -> float:
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(q * len(xs)))]


def _lag_line(name: str, lags: list) -> str:
    got = [x for x in lags if x is not None]
    if not lags:
        return f"  {name}: no events"
    if not got:
        return f"  {name}: n={len(lags)}, no move within window"
    before = sum(1 for x in got if x <= 0)
    return (f"  {name}: n={len(lags)} moved={len(got)} ({len(got)/len(lags):.0%})  "
            f"median={statistics.median(got):.0f}ms  p25={_q(got,.25):.0f}  p75={_q(got,.75):.0f}  "
            f"moved_before_our_recv={before} ({before/len(got):.0%})")


def report(games: list[Game], cfg: dict) -> dict:
    result = {"games": [], "by_mode": {}}
    for mode in ("ws", "rest"):
        gs = [g for g in games if g.mode == mode]
        if not gs:
            continue
        rows, spr = [], {}
        flow_bins: dict[int, list[float]] = {}
        flow_events, baselines = 0, []
        for g in gs:
            r = score_obs(g, cfg)
            rows += r
            for st, xs in spreads(g, cfg).items():
                spr.setdefault(st, []).extend(xs)
            fl = trade_flow(g, cfg)
            flow_events += fl["events"]
            if fl["baseline_per_s"] is not None:
                baselines.append(fl["baseline_per_s"])
            for b, (tw, ag) in fl["bins"].items():
                acc = flow_bins.setdefault(b, [0.0, 0.0])
                acc[0] += tw
                acc[1] += ag
            gaps = g.poll_gaps
            result["games"].append({
                "file": g.path.name, "mode": g.mode, "markets": len(g.series),
                "scores": len(g.scores), "obs": len(r), "trades": len(g.trades),
                "median_poll_gap_ms": statistics.median(gaps) if gaps else None,
            })

        print(f"\n=== {mode.upper()} games: {len(gs)}  (score x market observations: {len(rows)}) ===")
        if mode == "rest":
            print("  (book polled ~1 s: lags below are upper-bound / coarse)")
        gaps = [x for g in gs for x in g.poll_gaps]
        if gaps:
            print(f"  score poll gap (uncertainty in when the feed changed): median {statistics.median(gaps):.0f}ms")

        print(f"\n Lag from our score receive to price move (>= {cfg['move_threshold_c']}c toward scorer):")
        print(_lag_line("mid       ", [r["mid_lag_ms"] for r in rows]))
        print(_lag_line("stale side", [r["stale_lag_ms"] for r in rows]))
        late = [r for r in rows if r["period"] and r["period"] >= 4]
        if late:
            print(_lag_line("stale side, Q4+", [r["stale_lag_ms"] for r in late]))

        print("\n Event study: signed mid change vs. t-%gs (cents, + = toward scorer)" % cfg["pre_ref_s"])
        study = {}
        for o in cfg["study_offsets_s"]:
            xs = [r["study"][str(o)] for r in rows if r["study"][str(o)] is not None]
            if xs:
                study[o] = {"n": len(xs), "mean": statistics.mean(xs), "median": statistics.median(xs)}
                print(f"  {o:>6}s  n={len(xs):<4} mean={study[o]['mean']:+.2f}  median={study[o]['median']:+.2f}")

        base = statistics.mean(baselines) if baselines else None
        print(f"\n Taker flow around {flow_events} scores (contracts per event per second; "
              f"live baseline {base:.2f}/s per game)" if base is not None else
              f"\n Taker flow around {flow_events} scores (no live baseline)")
        flow = {}
        if flow_events:
            for b in sorted(flow_bins):
                tw, ag = (x / flow_events for x in flow_bins[b])
                flow[b] = {"toward": tw, "against": ag}
                ratio = f"  x{(tw + ag) / base:.1f} baseline" if base else ""
                print(f"  [{b:+3d}s,{b+1:+3d}s)  toward={tw:7.1f}  against={ag:7.1f}{ratio}")

        print("\n Spread (cents, time-weighted, per market):")
        spread_out = {}
        for st in ("pregame", "live", "final"):
            xs = spr.get(st)
            if xs:
                spread_out[st] = {"n_s": len(xs), "median": statistics.median(xs), "mean": statistics.mean(xs)}
                print(f"  {st:8s} median={statistics.median(xs):.1f}  mean={statistics.mean(xs):.2f}  ({len(xs)} s)")

        result["by_mode"][mode] = {"observations": rows, "study": study, "flow": flow,
                                   "flow_events": flow_events, "baseline_per_s": base, "spread": spread_out}

    print("\n Games:")
    for gi in result["games"]:
        print(f"  {gi['mode']:4s} {gi['file']}  scores={gi['scores']} obs={gi['obs']} trades={gi['trades']}")
    return result


def main(argv: list[str] | None = None) -> int:
    cfg_all = load_config()
    cfg = cfg_all["analysis"]
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("files", nargs="*", type=Path)
    ap.add_argument("--mode", choices=["ws", "rest", "all"], default="all")
    ap.add_argument("--json", type=Path, help="write full results (incl. per-event rows) here")
    args = ap.parse_args(argv)

    files = args.files or sorted((ROOT / cfg["raw_dir"]).glob("*.jsonl"))
    games = [load_game(p) for p in files]
    if args.mode != "all":
        games = [g for g in games if g.mode == args.mode]
    if not games:
        print("no games", file=sys.stderr)
        return 1
    res = report(games, cfg)
    if args.json:
        assert_writable(args.json, cfg_all).write_text(json.dumps(res, indent=1, default=str))
        print(f"\nwrote {args.json}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
