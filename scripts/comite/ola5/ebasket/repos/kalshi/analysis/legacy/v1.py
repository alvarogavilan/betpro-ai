"""v1 (failed): is the in-game market priced right, and does it move the right amount after scores?

Model (ebball.model.winprob.WinProbModel): Brownian motion on score difference with real time remaining
estimated from period start times (no game clock yet), per-game drift from the pregame price.
  1. Calibration: market home-win probability vs. realized outcomes, by stage.
  2. Move size: market change around each isolated score vs. the model's change, by stage.
  3. Signal: when model and market disagree by >= edge_threshold_c, who was right?
Its pre-registered test (frozen model, 242 games) is re-run by analysis/legacy/repro.py.

Usage: python -m analysis.legacy.v1 [FILE ...] [--json out.json]
"""

from __future__ import annotations

import argparse
import json
import random
import statistics
import sys
from pathlib import Path

from ebball.data.games import Game, iso_to_ms, load_game
from ebball.data.market import buy_prices, home_prob, outcome, period_at, pregame_p, score_at
from ebball.model.winprob import WinProbModel, fit
from ebball.config import assert_writable
from ebball.util import ROOT, load_config


def stage(period: int, tau: float, late_tau: float) -> str:
    if tau <= late_tau:
        return "late"
    return "Q1-2" if period <= 2 else "Q3" if period == 3 else "Q4+"


def fit_inputs(g: Game) -> dict | None:
    qs = sorted(g.period_starts)
    if not qs or g.t_end is None:
        return None
    bounds = [g.period_starts[q] for q in qs] + [g.t_end]
    q_len, q_diff = {}, {}
    for i, q in enumerate(qs):
        q_len[q] = (bounds[i + 1] - bounds[i]) / 1000
        h0, a0 = score_at(g, bounds[i])
        h1, a1 = score_at(g, bounds[i + 1] - 1)
        q_diff[q] = (h1 - a1) - (h0 - a0)
    return {"q_len": q_len, "q_diff": q_diff}


def samples(g: Game, model: WinProbModel, mu: float, y: int, cfg: dict) -> list[dict]:
    out = []
    t1 = g.period_starts.get(1)
    if t1 is None or g.t_end is None:
        return out
    for t in range(t1, g.t_end, int(cfg["sample_s"] * 1000)):
        pm = home_prob(g, t)
        pa = period_at(g, t)
        if pm is None or pa is None:
            continue
        h, a = score_at(g, t + cfg["market_lead_ms"])
        tau = model.time_remaining(*pa)
        bh, ba = buy_prices(g, t)
        out.append({"game": g.event, "t": t, "period": pa[0], "tau": tau, "diff": h - a,
                    "market": pm, "model": model.p_home(h - a, tau, mu), "y": y,
                    "buy_home": bh, "buy_away": ba,
                    "stage": stage(pa[0], tau, cfg["late_tau_s"])})
    return out


def moves(g: Game, model: WinProbModel, mu: float, cfg: dict) -> list[dict]:
    out = []
    ts = [s["t_recv"] for s in g.scores]
    pre, post, iso = (int(cfg[k] * 1000) for k in ("move_pre_s", "move_post_s", "isolate_s"))
    for i, s in enumerate(g.scores):
        t0 = s["t_recv"]
        if g.state_at(t0) != "live" or not s.get("points"):
            continue
        if (i > 0 and t0 - ts[i - 1] < iso) or (i + 1 < len(ts) and ts[i + 1] - t0 <= post):
            continue
        pa = period_at(g, t0)
        p0, p1 = home_prob(g, t0 - pre), home_prob(g, t0 + post)
        if pa is None or p0 is None or p1 is None:
            continue
        tau = model.time_remaining(*pa)
        d1 = s["home"] - s["away"]
        d0 = d1 - (s["points"] if s["team"] == "home" else -s["points"])
        m0, m1 = model.p_home(d0, tau, mu), model.p_home(d1, tau, mu)
        # follow-through: +post -> +10 s, only if no further score in that span
        p10 = None
        if i + 1 >= len(ts) or ts[i + 1] > t0 + 10_000:
            p10 = home_prob(g, t0 + 10_000)
        out.append({"game": g.event, "t0": t0, "period": pa[0], "tau": tau, "team": s["team"],
                    "points": s["points"], "diff_before": d0, "market_pre": p0,
                    "market_d": p1 - p0, "model_d": m1 - m0, "model_pre": m0,
                    "after_d": (p10 - p1) if p10 is not None else None,
                    "stage": stage(pa[0], tau, cfg["late_tau_s"])})
    return out


def _slope(xs, ys) -> float | None:
    sxx = sum(x * x for x in xs)
    return sum(x * y for x, y in zip(xs, ys)) / sxx if sxx else None


def _corr(xs, ys) -> float | None:
    try:
        return statistics.correlation(xs, ys)
    except statistics.StatisticsError:
        return None


STAGES = ["Q1-2", "Q3", "Q4+", "late"]


def frozen_model(cfg: dict) -> WinProbModel:
    fm = cfg["frozen_model"]
    return WinProbModel(sigma=fm["sigma"], q_len={int(k): v for k, v in fm["q_len"].items()},
                        min_tau_s=cfg["min_tau_s"])


def report(games: list[Game], cfg: dict, model: WinProbModel | None = None) -> dict:
    usable = [g for g in games if outcome(g) is not None and pregame_p(g) is not None]
    if model is None:
        model = fit([f for g in usable if (f := fit_inputs(g))], min_tau_s=cfg["min_tau_s"])
        print("model: fitted on these games (in-sample)")
    else:
        print("model: FROZEN from config (pricing.frozen_model)")
    print(f"games: {len(usable)} usable of {len(games)}")
    print(f"model: sigma={model.sigma:.3f} pts/sqrt(s)  (= {model.sigma * 60 ** .5:.2f} pts per sqrt(min)); "
          f"quarter lengths (real s): " + ", ".join(f"Q{q}={v:.0f}" for q, v in sorted(model.q_len.items())))

    S, M = [], []
    for g in usable:
        mu = model.drift(pregame_p(g))
        S += samples(g, model, mu, outcome(g), cfg)
        M += moves(g, model, mu, cfg)

    # 1. calibration + Brier
    print(f"\n1. Calibration ({len(S)} samples every {cfg['sample_s']}s; samples within a game are correlated)")
    print("   market bin   n    games  market_mean  home_win_rate   model_mean")
    for lo in range(0, 100, 10):
        b = [s for s in S if lo / 100 <= s["market"] < (lo + 10) / 100 or (lo == 90 and s["market"] == 1)]
        if b:
            print(f"   {lo:3d}-{lo + 10:<3d}%  {len(b):5d}  {len({s['game'] for s in b}):4d}   "
                  f"{statistics.mean(s['market'] for s in b):9.3f}  {statistics.mean(s['y'] for s in b):12.3f}  "
                  f"{statistics.mean(s['model'] for s in b):10.3f}")
    print("\n   Brier score (lower = better)   market   model   n")
    brier = {}
    for st in STAGES + ["all"]:
        b = [s for s in S if st == "all" or s["stage"] == st]
        if b:
            bm = statistics.mean((s["market"] - s["y"]) ** 2 for s in b)
            bo = statistics.mean((s["model"] - s["y"]) ** 2 for s in b)
            brier[st] = {"market": bm, "model": bo, "n": len(b)}
            print(f"   {st:7s}                       {bm:.4f}  {bo:.4f}  {len(b)}")

    # 2. move size
    print(f"\n2. Move size around isolated scores (market p(t0+{cfg['move_post_s']}s) - p(t0-{cfg['move_pre_s']}s) "
          f"vs. model change), in cents of home-win prob")
    print("   stage    n    mean|model|  mean|market|  slope(mkt~model)  corr   follow-through +3..10s (toward scorer)")
    move_out = {}
    for st in STAGES + ["all"]:
        b = [m for m in M if st == "all" or m["stage"] == st]
        if len(b) < 3:
            continue
        xs, ys = [m["model_d"] * 100 for m in b], [m["market_d"] * 100 for m in b]
        ft = [(1 if m["team"] == "home" else -1) * m["after_d"] * 100 for m in b if m["after_d"] is not None]
        sl, co = _slope(xs, ys), _corr(xs, ys)
        move_out[st] = {"n": len(b), "slope": sl, "corr": co, "follow": statistics.mean(ft) if ft else None}
        print(f"   {st:7s} {len(b):4d}   {statistics.mean(map(abs, xs)):9.2f}   {statistics.mean(map(abs, ys)):10.2f}"
              f"   {sl:14.2f}   {co if co is not None else float('nan'):5.2f}"
              f"   {statistics.mean(ft) if ft else float('nan'):+.2f}c (n={len(ft)})")
    print("\n   by model move size:  n   mean model  mean market (signed toward scorer)  ratio")
    for lo, hi in [(0, 1), (1, 3), (3, 6), (6, 10), (10, 100)]:
        b = [m for m in M if lo <= abs(m["model_d"]) * 100 < hi]
        if b:
            sg = [1 if m["model_d"] >= 0 else -1 for m in b]
            mo = statistics.mean(s * m["model_d"] * 100 for s, m in zip(sg, b))
            mk = statistics.mean(s * m["market_d"] * 100 for s, m in zip(sg, b))
            print(f"   {lo:>3}-{hi:<3}c        {len(b):4d}   {mo:8.2f}   {mk:8.2f}   {mk / mo if mo else float('nan'):5.2f}")

    # 3. disagreement signal
    thr = cfg["edge_threshold_c"] / 100
    print(f"\n3. Model vs market disagreement >= {cfg['edge_threshold_c']}c: mean(outcome - market) "
          f"(+ = home was underpriced). Needs >> {len(usable)} games to trust.")
    print("   stage    model>market: n games  edge   |  model<market: n games  edge")
    sig = {}
    for st in STAGES + ["all"]:
        b = [s for s in S if st == "all" or s["stage"] == st]
        up = [s for s in b if s["model"] - s["market"] >= thr]
        dn = [s for s in b if s["market"] - s["model"] >= thr]
        e_up = statistics.mean(s["y"] - s["market"] for s in up) if up else None
        e_dn = statistics.mean(s["y"] - s["market"] for s in dn) if dn else None
        sig[st] = {"up_n": len(up), "up_edge": e_up, "dn_n": len(dn), "dn_edge": e_dn}
        f = lambda e: f"{e * 100:+6.1f}c" if e is not None else "    n/a"
        print(f"   {st:7s} {len(up):5d} {len({s['game'] for s in up}):4d}  {f(e_up)}  |  "
              f"{len(dn):5d} {len({s['game'] for s in dn}):4d}  {f(e_dn)}")

    # 4. bootstrap + tradable strategy
    rng = random.Random(0)
    by_game: dict[str, list[dict]] = {}
    for s in S:
        by_game.setdefault(s["game"], []).append(s)
    gids = sorted(by_game)
    iters = cfg["bootstrap_iters"]

    def ci(stat) -> tuple[float, float, float]:
        point = stat(gids)
        vals = sorted(v for _ in range(iters) if (v := stat([rng.choice(gids) for _ in gids])) is not None)
        return point, vals[int(0.05 * len(vals))], vals[int(0.95 * len(vals))]

    print("\n4a. Brier(market) - Brier(model), 90% CI resampling games (+ = model better)")
    brier_ci = {}
    for st in STAGES + ["all"]:
        def stat(ids, st=st):
            b = [s for gid in ids for s in by_game[gid] if st == "all" or s["stage"] == st]
            if not b:
                return None
            return statistics.mean((s["market"] - s["y"]) ** 2 - (s["model"] - s["y"]) ** 2 for s in b)
        p, lo, hi = ci(stat)
        brier_ci[st] = (p, lo, hi)
        print(f"   {st:7s} {p:+.4f}  [{lo:+.4f}, {hi:+.4f}]")

    fee = cfg["taker_fee_rate"]
    print(f"\n4b. Strategy: per game, first sample in stage with |model - market| >= {cfg['edge_threshold_c']}c,"
          f" buy the underpriced side at the ask + taker fee, hold to settlement. 1 contract per game.")
    print("   stage    trades  win%   mean P&L/contract  90% CI            avg price")
    strat = {}
    for st in STAGES + ["all"]:
        trades = {}
        for gid in gids:
            for s in by_game[gid]:
                if (st != "all" and s["stage"] != st) or s["buy_home"] is None or s["buy_away"] is None:
                    continue
                if s["model"] - s["market"] >= thr:
                    px, win = s["buy_home"], s["y"]
                elif s["market"] - s["model"] >= thr:
                    px, win = s["buy_away"], 1 - s["y"]
                else:
                    continue
                trades[gid] = {"px": px, "pnl": win - px - fee * px * (1 - px), "win": win,
                               "t": s["t"], "model": s["model"], "market": s["market"],
                               "side": "home" if s["model"] > s["market"] else "away",
                               "fee": fee * px * (1 - px)}
                break
        if not trades:
            continue
        tids = sorted(trades)
        p, lo, hi = ci(lambda ids: statistics.mean(trades[i]["pnl"] for i in ids if i in trades)
                       if any(i in trades for i in ids) else None)
        strat[st] = {"n": len(tids), "pnl": p, "ci": (lo, hi), "trades": trades}
        print(f"   {st:7s} {len(tids):5d}  {statistics.mean(trades[i]['win'] for i in tids):4.0%}"
              f"   {p * 100:+7.1f}c        [{lo * 100:+6.1f}c, {hi * 100:+6.1f}c]   "
              f"{statistics.mean(trades[i]['px'] for i in tids):.2f}")

    return {"model": {"sigma": model.sigma, "q_len": model.q_len}, "brier": brier, "brier_ci": brier_ci,
            "moves": move_out, "signal": sig, "strategy": strat, "samples": S, "score_moves": M}


def main(argv: list[str] | None = None) -> int:
    cfg_all = load_config(require_signal=True)
    cfg = cfg_all["pricing"]
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("files", nargs="*", type=Path)
    ap.add_argument("--json", type=Path)
    ap.add_argument("--lead-ms", type=int, default=None,
                    help="override market_lead_ms. Use 0 for the tradable strategy: only the score our feed "
                         "has at t (the default lead peeks ~1.75 s ahead to line up with the market)")
    ap.add_argument("--frozen", action="store_true", help="use pricing.frozen_model instead of refitting")
    ap.add_argument("--since", help="only games with scheduled start >= this ISO UTC time")
    ap.add_argument("--until", help="only games with scheduled start < this ISO UTC time")
    ap.add_argument("--test", action="store_true",
                    help="the pre-registered out-of-sample test (WRITEUP.md, section 4): "
                         "--frozen --lead-ms 0 --since <pricing.test_since>")
    args = ap.parse_args(argv)
    if args.test:
        args.frozen, args.lead_ms, args.since = True, 0, args.since or cfg["test_since"]
    if args.lead_ms is not None:
        cfg = {**cfg, "market_lead_ms": args.lead_ms}
        print(f"market_lead_ms = {args.lead_ms}")
    files = args.files or sorted((ROOT / cfg_all["analysis"]["raw_dir"]).glob("*.jsonl"))
    games = [load_game(p) for p in files]
    since = iso_to_ms(args.since) if args.since else None
    until = iso_to_ms(args.until) if args.until else None
    games = [g for g in games if g.start_date
             and (since is None or iso_to_ms(g.start_date) >= since)
             and (until is None or iso_to_ms(g.start_date) < until)]
    if args.since or args.until:
        print(f"games scheduled in [{args.since or '-'}, {args.until or '-'}): {len(games)}")
    if not games:
        print("no games", file=sys.stderr)
        return 1
    res = report(games, cfg, frozen_model(cfg) if args.frozen else None)
    if args.json:
        assert_writable(args.json, cfg_all).write_text(json.dumps(res, default=str))
        print(f"\nwrote {args.json}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
