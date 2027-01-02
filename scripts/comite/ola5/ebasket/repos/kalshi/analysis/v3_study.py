"""The v3 development study: win probability on the stream game clock, 10-fold cross-validation.

Model (ebball.model.winprob.ClockModel): margin still to come ~ N(beta * z0 * g, sigma^2 * (g + c)), g = game
seconds left from the AS-OF clock (only frames received by t), z0 = team strength from the pregame price.
sigma, beta, c fitted by maximum likelihood inside each training fold, on one window (all / q4 / late).

Cross-validation: games sorted by scheduled start, cut into cv_folds contiguous blocks; each block predicted by
models fitted on the other blocks. Reference: the market mid on the same rows.
Strategy (info): in the trading window, at the first row where model P(side) - ask - fee >= ev_min and the ask
has >= order_contracts, buy and hold. Entry guard (--filter): the same rule on 1 s rows with and without
ebball.model.guard.MoveGuard, guard settings chosen inside each fold. This is the study that chose the rule;
its choices were made on these same games, so its out-of-sample numbers are optimistic.

Usage: python -m analysis.v3_study [--rebuild] [--filter]
"""

from __future__ import annotations

import argparse
import bisect
import math
import random
import statistics

from ebball.backtest.samples import (build_cache, end_margin, fit_window, in_stage, load_samples, logloss,
                                     stage_of)
from ebball.model.guard import MoveGuard
from ebball.model.winprob import ClockModel
from ebball.strategy.fees import fee_per_contract
from ebball.strategy.rule import EntryRule
from ebball.util import load_config


def boot_ci(per_game: dict[str, float], ids: list[str], iters: int, seed: int = 0) -> tuple[float, float]:
    """90% CI of the mean over games, resampling games."""
    rng = random.Random(seed)
    means = []
    for _ in range(iters):
        v = [per_game[i] for i in (rng.choice(ids) for _ in ids) if i in per_game]
        if v:
            means.append(statistics.mean(v))
    means.sort()
    return means[int(.05 * len(means))], means[int(.95 * len(means))]


def strategy(preds: dict[str, list[tuple[dict, float]]], games: dict[str, dict], c: dict, ev_min: float
             ) -> dict[str, dict]:
    """First qualifying entry per game in the trading window (as-of clock). preds: event -> [(row, p_home)]."""
    n, rate, late = c["order_contracts"], c["taker_fee_rate"], c["late_g_s"]
    trades = {}
    for ev, rows in preds.items():
        y = games[ev]["y"]
        for r, ph in rows:
            if r["q"] < 4 or r["g"] > late:
                continue
            hit = None
            for px, sz, p_side, win in ((r["bh"], r["sh"], ph, y), (r["ba"], r["sa"], 1 - ph, 1 - y)):
                if px is None or px >= 1 or (sz is not None and sz < n):
                    continue
                fee = fee_per_contract(px, rate, n)
                if p_side - px - fee >= ev_min:
                    hit = {"pnl": win - px - fee, "px": px, "win": win, "ev": p_side - px - fee}
                    break
            if hit:
                trades[ev] = hit
                break
    return trades


def guarded_trade(G: dict, model: ClockModel, c: dict, ev_min: float, guard=None) -> tuple[dict | None, list, int]:
    """First qualifying entry on the 1 s rows (ebball.strategy.rule.EntryRule, the paper trader's rule), optionally
    behind a MoveGuard. Returns (trade or None, blocked candidates, candidates the guard couldn't measure)."""
    y, rows = G["y"], G["fine"]
    ts = [r["t"] for r in rows]
    rule = EntryRule(model, G["p0"], ev_min, c["order_contracts"], c["taker_fee_rate"], c["late_g_s"], guard)

    def info(e: dict) -> dict:
        win = y if e["side"] == "home" else 1 - y
        j = bisect.bisect_left(ts, e["t"] + 5000)
        r = rows[bisect.bisect_left(ts, e["t"])]
        sgn = 1 if e["side"] == "home" else -1
        return {"t": e["t"], "side": e["side"], "px": e["px"], "fee": e["fee"], "win": win, "p": e["p"],
                "pnl": win - e["px"] - e["fee"], "next5": (rows[j]["d"] - r["d"]) * sgn if j < len(rows) else None}

    for r in rows:
        e = rule.step(r["t"], r["g"], r["d"], r["mkt"], r["bh"], r["sh"], r["ba"], r["sa"])
        if e:
            return info(e), [info(x) for x in rule.blocked], rule.unmeasured
    return None, [info(x) for x in rule.blocked], rule.unmeasured


def _summary(trades: dict[str, dict], ids: list[str], iters: int) -> str:
    if not trades:
        return "    0 trades"
    pnl = {e: x["pnl"] for e, x in trades.items()}
    lo, hi = boot_ci(pnl, ids, iters)
    stale = [x for x in trades.values() if (x["next5"] or 0) < 0]
    return (f"{len(trades):5d} trades  win {statistics.mean(x['win'] for x in trades.values()):4.0%}  "
            f"P&L {statistics.mean(pnl.values()) * 100:+6.2f}c  [{lo * 100:+6.2f}c, {hi * 100:+6.2f}c]  "
            f"score against us within 5 s: {len(stale) / len(trades):4.0%}")


def filter_study(games: list[dict], c: dict, window: str) -> None:
    """Held-out taker P&L on 1 s rows, without and with the entry guard. Guard parameters (W, X) are chosen
    inside the cross-validation: for each fold, the grid point with the highest total P&L on the other folds'
    games, then applied to this fold. (Each game's model is its outer-fold model; the training games' models saw
    the test fold, which moves sigma negligibly.)"""
    f = c["filter"]
    late, ev_min, iters = c["late_g_s"], f["ev_min_c"] / 100, c["bootstrap_iters"]
    k = c["cv_folds"]
    folds = [games[i * len(games) // k:(i + 1) * len(games) // k] for i in range(k)]
    model_of = {}
    for i, test in enumerate(folds):
        m = fit_window([G for j, fo in enumerate(folds) if j != i for G in fo], window, late)
        for G in test:
            model_of[G["event"]] = m
    ids = [G["event"] for G in games if G["fine"]]
    grid = [(w, x) for w in f["window_s"] for x in f["threshold_c"]]
    res: dict = {None: {}, **{p: {} for p in grid}}
    for G in games:
        if not G["fine"]:
            continue
        m = model_of[G["event"]]
        res[None][G["event"]] = guarded_trade(G, m, c, ev_min)
        for w, x in grid:
            res[(w, x)][G["event"]] = guarded_trade(G, m, c, ev_min, MoveGuard(w, x / 100))

    def trades(p, evs=None):
        return {e: r[0] for e, r in res[p].items() if r[0] and (evs is None or e in evs)}

    print(f"\n== Entry guard study: {len(ids)} games with 1 s rows; model window '{window}'; EV >= {f['ev_min_c']}c; "
          f"Q4/OT, as-of g <= {late} s; one entry per game")
    base = trades(None)
    print(f"   no guard        {_summary(base, ids, iters)}")
    held, chosen = {}, []
    for test in folds:
        tid = {G["event"] for G in test}
        best = max(grid, key=lambda p: sum(x["pnl"] for e, x in trades(p).items() if e not in tid))
        chosen.append(best)
        held.update(trades(best, tid))
    print(f"   guard (in-fold) {_summary(held, ids, iters)}")
    print("   chosen per fold (W s, X c): " + "  ".join(f"{w}/{x}" for w, x in chosen))

    # baseline trades the chosen guard blocked vs. let through (same row; see guarded_trade)
    blk, kept = [], []
    for test, p in zip(folds, chosen):
        for G in test:
            e = G["event"]
            if e not in base:
                continue
            b = base[e]
            hit = any(x["t"] == b["t"] and x["side"] == b["side"] for x in res[p][e][1])
            (blk if hit else kept).append(b)
    for name, v in (("blocked", blk), ("let through", kept)):
        if v:
            st = sum((x["next5"] or 0) < 0 for x in v) / len(v)
            print(f"   no-guard trades {name:11s}: {len(v):4d}  P&L {statistics.mean(x['pnl'] for x in v) * 100:+6.2f}c"
                  f"  score against us within 5 s: {st:4.0%}")
    um = sum(res[p][G['event']][2] for test, p in zip(folds, chosen) for G in test if G["event"] in res[p])
    print(f"   candidate entries the guard couldn't measure (no price at both ends), let through: {um}")

    print("\n   Grid, all games (info only; the in-fold line above is the result):")
    for p in grid:
        print(f"   W={p[0]:>2d}s X={p[1]}c  {_summary(trades(p), ids, iters)}")
    print(f"\n   Tried: {len(grid)} guard settings, chosen inside each fold.")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--rebuild", action="store_true", help="rebuild every cached game")
    ap.add_argument("--filter", action="store_true", help="also run the entry guard study (1 s rows)")
    args = ap.parse_args()
    cfg_all = load_config(require_signal=True)
    c = cfg_all["pricing_v3"]
    late = c["late_g_s"]
    build_cache(cfg_all, args.rebuild)
    games = load_samples(cfg_all)
    by_ev = {G["event"]: G for G in games}
    k = c["cv_folds"]
    folds = [games[i * len(games) // k:(i + 1) * len(games) // k] for i in range(k)]
    ids = [G["event"] for G in games]
    print(f"\ngames: {len(games)} usable ({games[0]['start_date']} .. {games[-1]['start_date']}), "
          f"rows: {sum(len(G['rows']) for G in games)}, {k} folds of ~{len(games) // k} games")

    # ---- diagnostic (in-sample, all games): how much the margin moves per game-second, by time left
    print("\nDiagnostic, all games in-sample: sigma per sqrt(game s) by hindsight time left, regulation rows")
    print("   g left      rows   sigma  (sqrt(mean(resid^2 / g)), resid = margin at end of regulation - now)")
    for lo, hi in ((5, 15), (15, 30), (30, 60), (60, 120), (120, 300), (300, 600), (600, 1200)):
        v = [(end_margin(G, r["q"]) - r["d"]) ** 2 / r["gh"] for G in games for r in G["rows"]
             if r["q"] <= 4 and r["gh"] is not None and lo <= r["gh"] < hi]
        if v:
            print(f"   {lo:4d}-{hi:<5d} {len(v):7d}   {math.sqrt(statistics.mean(v)):.3f}")

    # ---- cross-validation
    from analysis.legacy.v2 import frozen      # v2 reference model
    old, _ = frozen(cfg_all["pricing_v2"])
    preds: dict[str, dict[str, list]] = {w: {} for w in c["windows"]}
    preds["v2 (old)"], preds["market"] = {}, {}
    params = {w: [] for w in c["windows"]}
    for i, test in enumerate(folds):
        train = [G for j, f in enumerate(folds) if j != i for G in f]
        for w in c["windows"]:
            m = fit_window(train, w, late)
            params[w].append(m)
            for G in test:
                z0 = m.z0(G["p0"])
                preds[w][G["event"]] = [(r, m.p_home(r["d"], r["g"], z0)) for r in G["rows"]]
    for G in games:
        mu = old.drift(G["p0"])
        preds["v2 (old)"][G["event"]] = [(r, old.p_home(r["d"], old.time_remaining(r["fq"], r["fe"]), mu))
                                         for r in G["rows"]]
        preds["market"][G["event"]] = [(r, r["mkt"]) for r in G["rows"]]

    print("\nFitted per fold (sigma per sqrt(game s), beta, c game-s):")
    for w in c["windows"]:
        print(f"   {w:4s} " + "  ".join(f"{m.sigma:.3f}/{m.beta:+.2f}/{m.c:g}" for m in params[w]))

    # same rows for every model: has hindsight clock and a market price
    def per_game_ll(model: str, stage: str) -> dict[str, float]:
        out = {}
        for ev, rows in preds[model].items():
            y = by_ev[ev]["y"]
            v = [logloss(p, y) for r, p in rows
                 if r["mkt"] is not None and r["gh"] is not None and in_stage(stage_of(r, late), stage)]
            if v:
                out[ev] = statistics.mean(v)
        return out

    def pooled(model: str, stage: str) -> tuple[float, float, int]:
        ll, br = [], []
        for ev, rows in preds[model].items():
            y = by_ev[ev]["y"]
            for r, p in rows:
                if r["mkt"] is not None and r["gh"] is not None and in_stage(stage_of(r, late), stage):
                    ll.append(logloss(p, y))
                    br.append((p - y) ** 2)
        return statistics.mean(ll), statistics.mean(br), len(ll)

    models = list(c["windows"]) + ["v2 (old)", "market"]
    print("\nHeld-out forecasts (rows pooled; lower is better). Stages by hindsight clock.")
    print("   model       " + "".join(f"{s:>22s}" for s in ("all", "q4", "late")))
    res = {}
    for m in models:
        cells = []
        for s in ("all", "q4", "late"):
            ll, br, n = pooled(m, s)
            res[(m, s)] = ll
            cells.append(f"{ll:.4f} / {br:.4f} n={n}")
        print(f"   {m:10s}" + "".join(f"{x:>24s}" for x in cells))
    print("   (log-loss / Brier)")

    st = c["select_stage"]
    best = min(res[(w, st)] for w in c["windows"])
    chosen = next(w for w in c["windows"] if res[(w, st)] <= best + 0.002)   # windows listed largest first
    print(f"\nSelection ({st} log-loss): " + ", ".join(f"{w} {res[(w, st)]:.4f}" for w in c["windows"])
          + f"  -> {chosen}")

    print("\nDifferences in per-game mean log-loss, game-bootstrap 90% CI (negative = first is better):")
    for s in ("q4", "late"):
        a = per_game_ll(chosen, s)
        for ref in ("v2 (old)", "market"):
            b = per_game_ll(ref, s)
            common = [e for e in a if e in b]
            diff = {e: a[e] - b[e] for e in common}
            lo, hi = boot_ci(diff, common, c["bootstrap_iters"])
            print(f"   {s:3s} {chosen} - {ref:9s}: {statistics.mean(diff.values()):+.4f}  [{lo:+.4f}, {hi:+.4f}]"
                  f"  ({len(common)} games)")

    print(f"\nCalibration, {chosen}, stage late (held-out): predicted home prob bin -> rows, mean pred, home won")
    bins = [[] for _ in range(10)]
    for ev, rows in preds[chosen].items():
        for r, p in rows:
            if r["gh"] is not None and stage_of(r, late) == "late":
                bins[min(int(p * 10), 9)].append((p, by_ev[ev]["y"]))
    for i, b in enumerate(bins):
        if b:
            print(f"   {i / 10:.1f}-{(i + 1) / 10:.1f}  {len(b):6d}  {statistics.mean(p for p, _ in b):.3f}  "
                  f"{statistics.mean(y for _, y in b):.3f}")

    print(f"\nStrategy on held-out games (info): Q4/OT, as-of g <= {late} s, EV after ask + fee >= threshold, "
          f">= {c['order_contracts']} contracts at the ask, one entry per game")
    print("   model        ev_min  trades  win%   mean P&L    90% CI            mean price")
    for m in models[:-1]:
        for ev_c in c["ev_min_c"]:
            tr = strategy(preds[m], by_ev, c, ev_c / 100)
            if not tr:
                print(f"   {m:10s}   {ev_c:3d}c       0")
                continue
            pnl = {e: x["pnl"] for e, x in tr.items()}
            lo, hi = boot_ci(pnl, ids, c["bootstrap_iters"])
            print(f"   {m:10s}   {ev_c:3d}c   {len(tr):5d}  {statistics.mean(x['win'] for x in tr.values()):4.0%}  "
                  f"{statistics.mean(pnl.values()) * 100:+6.2f}c   [{lo * 100:+6.2f}c, {hi * 100:+6.2f}c]   "
                  f"{statistics.mean(x['px'] for x in tr.values()) * 100:4.1f}c")
    print(f"\nTried: {len(c['windows'])} fit windows (selection by {st} log-loss); strategy table: "
          f"{len(models) - 1} models x {len(c['ev_min_c'])} thresholds, info only.")
    if args.filter:
        filter_study(games, c, chosen)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
