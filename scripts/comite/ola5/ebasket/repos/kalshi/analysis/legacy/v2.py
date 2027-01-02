"""v2 (failed): time-ordered cross-validation on the development games, then one frozen holdout test.

Variants (each refit on the training folds only): v1 method; + end-delay fix; + averaged pregame price;
+ late-game variance curve. Selected by held-out Q4+ log loss. Strategy: at the first sample per game in the
late window where model P(side) - ask - fee >= ev_min, buy that side (fee rounded up per order).
Its pre-registered holdout (frozen model, 683 games) is re-run by analysis/legacy/repro.py.

Usage: python -m analysis.legacy.v2                    cross-validation on development games
       python -m analysis.legacy.v2 --holdout UNTIL     the pre-registered v2 test
"""

from __future__ import annotations

import argparse
import math
import random
import statistics

from analysis.legacy import v1
from ebball.data import market
from ebball.data.games import Game, iso_to_ms, load_game
from ebball.model.winprob import WinProbModel, WinProbModelV2, fit, fit_sigma_curve
from ebball.strategy.fees import fee_per_contract
from ebball.strategy.fills import buy
from ebball.util import ROOT, load_config


VARIANTS = ["v1", "v1b", "v2a", "v2b"]


def t_live(g: Game) -> int | None:
    live = [t for t, to in g.states if to == "live"]
    return live[0] if live else g.period_starts.get(1)


def pregame_avg(g: Game, window_s: float) -> float | None:
    t0 = t_live(g)
    if t0 is None:
        return None
    v = [p for t in range(t0 - 5000 - int(window_s * 1000), t0 - 5000 + 1, 1000)
         if (p := market.home_prob(g, t)) is not None]
    return statistics.mean(v) if v else None


def fit_inputs(g: Game, end_delay_s: float) -> dict | None:
    f = v1.fit_inputs(g)
    if f is None:
        return None
    last = max(f["q_len"])
    f["q_len"][last] = max(f["q_len"][last] - end_delay_s, 1.0)
    return f


def game_end(g: Game, end_delay_s: float) -> int:
    return g.t_end - int(end_delay_s * 1000)


def build(variant: str, train: list[Game], c: dict) -> tuple[WinProbModel, callable]:
    """Returns (model, pregame_fn)."""
    delay = 0.0 if variant == "v1" else c["end_delay_s"]
    model = fit([f for g in train if (f := (v1.fit_inputs(g) if variant == "v1" else fit_inputs(g, delay)))],
                min_tau_s=c["min_tau_s"] if variant != "v1" else 15.0)
    pre = (lambda g: market.pregame_p(g)) if variant in ("v1", "v1b") else (lambda g: pregame_avg(g, c["pregame_window_s"]))
    if variant != "v2b":
        return model, pre
    # sigma curve from residuals to the (corrected) end, using ACTUAL remaining time
    m = WinProbModelV2(sigma=model.sigma, q_len=model.q_len, min_tau_s=model.min_tau_s)
    for _ in range(2):
        rows = []
        for g in train:
            p0 = pre(g)
            if p0 is None:
                continue
            mu = m.drift(p0)
            t1, te = g.period_starts.get(1), game_end(g, delay)
            hf, af = g.scores[-1]["home"], g.scores[-1]["away"]
            for t in range(t1, te, 30_000):
                h, a = market.score_at(g, t)
                r = (te - t) / 1000
                if r > 0:
                    rows.append({"r": r, "resid": (hf - af) - (h - a) - mu * r})
        s, a, b = fit_sigma_curve(rows)
        m = WinProbModelV2(sigma=s, q_len=model.q_len, min_tau_s=model.min_tau_s, a=a, b=b)
    return m, pre


def eval_samples(g: Game, c: dict) -> list[dict]:
    """Variant-independent samples (true remaining time from the corrected end)."""
    out = []
    t1, te = g.period_starts.get(1), game_end(g, c["end_delay_s"])
    y = market.outcome(g)
    for t in range(t1, te, int(c["sample_s"] * 1000)):
        pa, pm = market.period_at(g, t), market.home_prob(g, t)
        if pa is None or pm is None:
            continue
        h, a = market.score_at(g, t)
        r = (te - t) / 1000
        out.append({"game": g.event, "t": t, "pa": pa, "d": h - a, "market": pm, "y": y, "r": r,
                    "stage": "late" if r <= c["late_tau_s"] else ("Q4+" if pa[0] >= 4 else "early")})
    return out


def logloss(p: float, y: int) -> float:
    p = min(max(p, 1e-4), 1 - 1e-4)
    return -math.log(p if y else 1 - p)


def score_variant(model, pre, games: list[Game], S: dict[str, list[dict]]) -> list[dict]:
    rows = []
    for g in games:
        p0 = pre(g)
        if p0 is None:
            continue
        mu = model.drift(p0)
        for s in S[g.event]:
            p = model.p_home(s["d"], model.time_remaining(*s["pa"]), mu)
            rows.append({**s, "model": p})
    return rows


def metrics(rows: list[dict], stage: str | None) -> dict:
    b = [r for r in rows if stage is None or r["stage"] == stage or (stage == "Q4+" and r["stage"] == "late")]
    return {"n": len(b), "games": len({r["game"] for r in b}),
            "logloss": statistics.mean(logloss(r["model"], r["y"]) for r in b),
            "logloss_mkt": statistics.mean(logloss(r["market"], r["y"]) for r in b),
            "brier": statistics.mean((r["model"] - r["y"]) ** 2 for r in b),
            "brier_mkt": statistics.mean((r["market"] - r["y"]) ** 2 for r in b)}


def strategy(model, pre, games: list[Game], c: dict, ev_min: float) -> dict[str, dict]:
    trades = {}
    rate, n = c["taker_fee_rate"], c["order_contracts"]
    for g in games:
        p0 = pre(g)
        if p0 is None:
            continue
        mu = model.drift(p0)
        y = market.outcome(g)
        t1, te = g.period_starts.get(1), game_end(g, c["end_delay_s"])
        for t in range(t1, te, int(c["sample_s"] * 1000)):
            pa = market.period_at(g, t)
            if pa is None:
                continue
            tau = model.time_remaining(*pa)
            if tau > c["late_tau_s"]:
                continue
            h, a = market.score_at(g, t)
            ph = model.p_home(h - a, tau, mu)
            done = False
            for side, p_side, win in (("home", ph, y), ("away", 1 - ph, 1 - y)):
                px, sz = buy(g, t, side)
                if px is None or px >= 1 or (sz is not None and sz < n):
                    continue  # no ask, or not enough size for one order of n contracts
                fee = fee_per_contract(px, rate, n)
                if p_side - px - fee >= ev_min:
                    trades[g.event] = {"pnl": win - px - fee, "px": px, "size": sz, "ev": p_side - px - fee,
                                       "win": win}
                    done = True
                    break
            if done:
                break
    return trades


def boot_ci(values_by_game: dict[str, float], all_games: list[str], iters: int, seed: int = 0):
    rng = random.Random(seed)
    out = []
    for _ in range(iters):
        v = [values_by_game[i] for i in (rng.choice(all_games) for _ in all_games) if i in values_by_game]
        if v:
            out.append(statistics.mean(v))
    out.sort()
    return out[int(.05 * len(out))], out[int(.95 * len(out))]


def frozen(c: dict) -> tuple[WinProbModel, callable]:
    f = c["frozen"]
    q = {int(k): v for k, v in f["q_len"].items()}
    if f["variant"] == "v2b":
        model = WinProbModelV2(sigma=f["sigma"], q_len=q, min_tau_s=c["min_tau_s"], a=f["a"], b=f["b"])
    else:
        model = WinProbModel(sigma=f["sigma"], q_len=q, min_tau_s=15.0 if f["variant"] == "v1" else c["min_tau_s"])
    if f["variant"] in ("v1", "v1b"):
        return model, lambda g: market.pregame_p(g)
    return model, lambda g: pregame_avg(g, c["pregame_window_s"])


def load_holdout(cfg: dict, until_iso: str | None) -> list[Game]:
    c = cfg["pricing_v2"]
    lo = iso_to_ms(c["dev_until"])
    hi = iso_to_ms(until_iso) if until_iso else None
    out = []
    for p in sorted((ROOT / cfg["analysis"]["raw_dir"]).glob("*.jsonl")):
        g = load_game(p)
        if not g.start_date or iso_to_ms(g.start_date) < lo or (hi is not None and iso_to_ms(g.start_date) >= hi):
            continue
        if market.outcome(g) is not None and market.pregame_p(g) is not None and 1 in g.period_starts:
            out.append(g)
    return out


def holdout(cfg: dict, until_iso: str) -> int:
    """The pre-registered v2 test (WRITEUP.md, section 5). Run once."""
    c = cfg["pricing_v2"]
    f = c["frozen"]
    games = load_holdout(cfg, until_iso)
    print(f"v2 holdout: {len(games)} usable games scheduled in [{c['dev_until']}, {until_iso})")
    if len(games) < f["min_games"]:
        print(f"fewer than the pre-registered {f['min_games']} games; not running")
        return 1
    model, pre = frozen(c)
    print(f"frozen model: {f['variant']} sigma={model.sigma} q_len={model.q_len}; "
          f"rule: EV after ask + fee >= {f['ev_min_c']}c, est. tau <= {c['late_tau_s']} s, "
          f"{c['order_contracts']}-contract orders")
    tr = strategy(model, pre, games, c, f["ev_min_c"] / 100)
    ids = [g.event for g in games]
    pnl = {gid: x["pnl"] for gid, x in tr.items()}
    lo, hi = boot_ci(pnl, ids, c["bootstrap_iters"])
    mean = statistics.mean(pnl.values()) if pnl else float("nan")
    print(f"\nPRIMARY: trades={len(tr)}  win={statistics.mean(x['win'] for x in tr.values()):.0%}  "
          f"mean P&L={mean * 100:+.2f}c/contract  90% CI [{lo * 100:+.2f}c, {hi * 100:+.2f}c]")
    print("RESULT:", "PASS" if mean > 0 and lo > 0 else "FAIL")
    S = {g.event: eval_samples(g, c) for g in games}
    rows = score_variant(model, pre, games, S)
    for st in ("Q4+", "late"):
        m = metrics(rows, st)
        print(f"secondary {st:7s}: logloss model {m['logloss']:.4f} vs market {m['logloss_mkt']:.4f}; "
              f"brier {m['brier']:.4f} vs {m['brier_mkt']:.4f} (n={m['n']}, games={m['games']})")
    return 0


def main() -> int:
    cfg = load_config(require_signal=True)
    c = cfg["pricing_v2"]
    ap = argparse.ArgumentParser()
    ap.add_argument("--write-frozen", action="store_true")
    ap.add_argument("--count", action="store_true", help="count usable holdout games (no results)")
    ap.add_argument("--holdout", metavar="UNTIL_ISO",
                    help="run the pre-registered v2 test on games scheduled in [dev_until, UNTIL_ISO)")
    args = ap.parse_args()
    if args.count:
        n = len(load_holdout(cfg, None))
        need = c.get("frozen", {}).get("min_games")
        print(f"usable holdout games so far: {n}" + (f" (need {need})" if need else ""))
        return 0
    if args.holdout:
        return holdout(cfg, args.holdout)
    until = iso_to_ms(c["dev_until"])

    games = []
    for p in sorted((ROOT / cfg["analysis"]["raw_dir"]).glob("*.jsonl")):
        g = load_game(p)
        if g.start_date and iso_to_ms(g.start_date) < until and market.outcome(g) is not None \
                and market.pregame_p(g) is not None and 1 in g.period_starts:
            games.append(g)
    games.sort(key=lambda g: g.start_date)
    print(f"development games: {len(games)} (scheduled before {c['dev_until']}); holdout never loaded")
    S = {g.event: eval_samples(g, c) for g in games}

    k = c["cv_folds"]
    folds = [games[i * len(games) // k:(i + 1) * len(games) // k] for i in range(k)]
    held: dict[str, list[dict]] = {v: [] for v in VARIANTS}
    strat: dict[tuple, dict] = {}
    params = {v: [] for v in VARIANTS}
    for i in range(1, k):
        train = [g for f in folds[:i] for g in f]
        test = folds[i]
        for v in VARIANTS:
            model, pre = build(v, train, c)
            params[v].append(model)
            held[v] += score_variant(model, pre, test, S)
            for ev in c["ev_min_c"]:
                strat.setdefault((v, ev), {}).update(strategy(model, pre, test, c, ev / 100))
        print(f"  fold {i}: train {len(train)} games -> test {len(test)}")

    print("\nHeld-out forecasting (lower is better). Stages by true remaining time.")
    print("   variant  stage    n      games  logloss  (market)   brier   (market)")
    res = {}
    for v in VARIANTS:
        for st in (None, "Q4+", "late"):
            m = metrics(held[v], st)
            res[(v, st)] = m
            print(f"   {v:7s}  {st or 'all':7s} {m['n']:6d} {m['games']:5d}   {m['logloss']:.4f}  ({m['logloss_mkt']:.4f})"
                  f"   {m['brier']:.4f}  ({m['brier_mkt']:.4f})")
    for v in ("v2b",):
        print(f"\n   {v} fitted curves per fold: " + "; ".join(
            f"sigma={m.sigma:.3f} a={m.a:.2f} b={m.b:.0f}" for m in params[v]))

    ll = {v: res[(v, "Q4+")]["logloss"] for v in VARIANTS}
    best = min(ll.values())
    chosen = next(v for v in VARIANTS if ll[v] <= best + 0.002)   # simplest within 0.002 of the best
    print("\nSelection (Q4+ held-out log-loss): " + ", ".join(f"{v} {ll[v]:.4f}" for v in VARIANTS)
          + f"  -> chosen: {chosen}")

    print("\nStrategy, held-out folds (info only; EV after ask + per-order fee >= threshold, late window, est.)")
    print("   variant  ev_min  trades  win%  mean P&L   90% CI            median ask size")
    test_ids = [g.event for f in folds[1:] for g in f]
    for v in VARIANTS:
        for ev in c["ev_min_c"]:
            tr = strat[(v, ev)]
            if not tr:
                continue
            lo, hi = boot_ci({g: x["pnl"] for g, x in tr.items()}, test_ids, 1000)
            sizes = [x["size"] for x in tr.values() if x["size"] is not None]
            print(f"   {v:7s}  {ev:4d}c  {len(tr):6d}  {statistics.mean(x['win'] for x in tr.values()):4.0%}"
                  f"  {statistics.mean(x['pnl'] for x in tr.values()) * 100:+6.1f}c   [{lo * 100:+5.1f}c, {hi * 100:+5.1f}c]"
                  f"   {statistics.median(sizes) if sizes else float('nan'):.0f}")

    if args.write_frozen:
        model, _ = build(chosen, games, c)
        print(f"\nFrozen {chosen} fitted on all {len(games)} development games. Config block:")
        print("  frozen_model:")
        print(f"    variant: {chosen}")
        print(f"    sigma: {model.sigma:.5f}")
        if isinstance(model, WinProbModelV2):
            print(f"    a: {model.a}")
            print(f"    b: {model.b}")
        print("    q_len: {" + ", ".join(f"{q}: {v:.1f}" for q, v in sorted(model.q_len.items())) + "}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
