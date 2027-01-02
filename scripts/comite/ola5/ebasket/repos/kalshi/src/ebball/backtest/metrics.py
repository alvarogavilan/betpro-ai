"""Per-trade results with bootstrap confidence intervals.

Each game has at most one trade, so resampling trades = resampling games. P&L is per contract, in dollars on a
$1 payout, after fees: win - price - fee.
"""

from __future__ import annotations

import math

import numpy as np

B = 10_000
SEED = 20261210
Z95, Z80POWER = 1.959964, 0.841621


def bootstrap(v, b: int = B, seed: int = SEED, q=(0.025, 0.975)) -> tuple[float, float]:
    """Percentile bootstrap CI of the mean."""
    v = np.asarray(v, float)
    idx = np.random.default_rng(seed).integers(0, len(v), size=(b, len(v)))
    s = v[idx].mean(axis=1)
    return float(np.quantile(s, q[0])), float(np.quantile(s, q[1]))


def trades_needed(mean: float, sd: float, z: float = 1.96, power_z: float = 0.0) -> int | None:
    """Trades for a z-interval to exclude zero if the true mean equals `mean` (power_z > 0: with that power).
    None when mean <= 0."""
    if mean <= 0:
        return None
    return math.ceil(((z + power_z) * sd / mean) ** 2)


def summarize(trades: list[dict], name: str) -> dict:
    """Mean P&L per contract with a 95% bootstrap CI, win rate, average price and fee, return on cost."""
    if not trades:
        return {"name": name, "n": 0}
    pnl = np.array([t["pnl"] for t in trades])
    cost = np.array([t["px"] + t["fee"] for t in trades])
    lo, hi = bootstrap(pnl)
    idx = np.random.default_rng(SEED).integers(0, len(pnl), size=(B, len(pnl)))
    roi = pnl[idx].sum(1) / cost[idx].sum(1)
    sd = float(pnl.std(ddof=1)) if len(pnl) > 1 else float("nan")
    m = float(pnl.mean())
    return {"name": name, "n": len(trades), "mean_c": m * 100, "ci95_c": [lo * 100, hi * 100],
            "sd_c": sd * 100, "win": float(np.mean([t["win"] for t in trades])),
            "avg_px": float(np.mean([t["px"] for t in trades])),
            "avg_fee_c": float(np.mean([t["fee"] for t in trades])) * 100,
            "roi": float(pnl.sum() / cost.sum()), "roi_ci95": [float(np.quantile(roi, .025)), float(np.quantile(roi, .975))],
            "usd_per_10": float(pnl.sum() * 10),
            "n_for_ci_excl_0": trades_needed(m, sd, 1.96),
            "n_for_80pct_power": trades_needed(m, sd, 1.96, 0.8416)}


def fmt(s: dict) -> str:
    if not s["n"]:
        return f"{s['name']:30s}    0 trades"
    need = s["n_for_ci_excl_0"]
    return (f"{s['name']:30s} n={s['n']:4d}  mean {s['mean_c']:+6.2f}c  95% CI [{s['ci95_c'][0]:+6.2f}, {s['ci95_c'][1]:+6.2f}]"
            f"  sd {s['sd_c']:.1f}c  win {s['win']:.0%} @ {s['avg_px']*100:.0f}c  ROI {s['roi']:+.1%}"
            f"  n for CI>0: {need if need else 'n/a (mean <= 0)'}")
