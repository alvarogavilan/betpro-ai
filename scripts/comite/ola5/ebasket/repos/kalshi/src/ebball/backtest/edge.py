"""Chance of an edge: how likely the rule's true average P&L per contract (after fees) is above zero.

Normal approximation on the sample average, trades treated as independent (one trade per game). Two readings:
the data alone (flat prior), and a skeptical normal(0, prior_sd_c) prior on the edge, i.e. the assumption that
real edges in a market like this are usually near zero. Used by the dashboard, live as paper trades settle.
"""

from __future__ import annotations

import json
import math
from pathlib import Path


Z90 = 1.6448536269514722               # one-sided 95% = two-sided 90% normal quantile


def _phi(x: float) -> float:
    return 0.5 * (1 + math.erf(x / math.sqrt(2)))


def _p_above(mean: float, se: float, c: float = 0.0) -> float:
    """P(true mean > c) for a normal estimate (mean, se)."""
    return (1.0 if mean > c else 0.0) if se <= 0 else _phi((mean - c) / se)


def _shrink(mean: float, se: float, tau: float) -> tuple[float, float]:
    """Posterior mean and sd of the true mean under a normal(0, tau) prior and a normal likelihood (mean, se)."""
    w = tau * tau / (tau * tau + se * se) if tau > 0 else 0.0
    return w * mean, math.sqrt(w) * se


def edge_stats(trades: list[dict], prior_sd_c: float = 3.0, thresholds_c=(1, 3, 5), min_trades: int = 10) -> dict:
    """Chance the rule has an edge, from its settled paper trades (one rule's trades; dashboard panel).

    Edge = the true average P&L per contract after fees. Normal approximation on the sample average, trades
    treated as independent (one trade per game). Two readings: the data alone (flat prior), and a skeptical
    normal(0, prior_sd_c) prior on the edge. `series` repeats both after each settled trade from `min_trades` on."""
    done = sorted((t for t in trades if t.get("settled")), key=lambda t: t["t_settle"])
    n = len(done)
    tau = prior_sd_c / 100
    out: dict = {"n": n, "min_trades": min_trades, "prior_sd": tau, "series": []}
    if n < 2:
        return out
    s = s2 = 0.0
    for k, t in enumerate(done, 1):
        x = t["pnl"]
        s += x
        s2 += x * x
        if k >= max(2, min_trades):
            m = s / k
            se = math.sqrt(max(0.0, (s2 - s * s / k) / (k - 1)) / k)
            pm, ps = _shrink(m, se, tau)
            out["series"].append({"k": k, "t": t["t_settle"], "mean": m, "p": _p_above(m, se), "p_prior": _p_above(pm, ps)})
    pnl = [t["pnl"] for t in done]
    m = sum(pnl) / n
    sd = math.sqrt(sum((x - m) ** 2 for x in pnl) / (n - 1))
    se = sd / math.sqrt(n)
    pm, ps = _shrink(m, se, tau)
    pre = [t["pnl"] + t.get("fee", 0.0) for t in done]           # fee is per contract
    mp = sum(pre) / n
    sep = math.sqrt(sum((x - mp) ** 2 for x in pre) / (n - 1) / n)

    def avg(key: str) -> float | None:
        return sum(t[key] for t in done) / n if all(t.get(key) is not None for t in done) else None

    out.update({
        "mean": m, "sd": sd, "se": se, "ci90": [m - Z90 * se, m + Z90 * se],
        "p": _p_above(m, se),
        "above": [{"c": c / 100, "p": _p_above(m, se, c / 100)} for c in thresholds_c],
        "p_prior": _p_above(pm, ps), "mean_prior": pm,
        "mean_pre_fee": mp, "p_pre_fee": _p_above(mp, sep),
        "win_rate": avg("win"), "avg_px": avg("px"), "avg_model_p": avg("p"), "avg_model_ev": avg("ev"),
        "n_needed": math.ceil((Z90 * sd / m) ** 2) if m > 0 else None,
    })
    return out


def load_trades(path: Path, rule: str | None = None) -> list[dict]:
    """Paper-trader log (entry and settle records) -> entries joined with their settlement, oldest first.
    Opens the file read-only; `rule` keeps one rule's trades."""
    entries, settles = {}, {}
    path = Path(path)
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            try:
                r = json.loads(line)
            except json.JSONDecodeError:
                continue
            if rule is not None and r.get("rule") != rule:
                continue
            key = (r.get("rule"), r.get("event"))
            if r.get("kind") == "entry":
                entries[key] = r
            elif r.get("kind") == "settle":
                settles[key] = r
    out = []
    for key, e in entries.items():
        s = settles.get(key)
        out.append({**e, "settled": s is not None,
                    **({k: s[k] for k in ("win", "pnl", "pnl_usd", "final_h", "final_a", "px_1s")} | {"t_settle": s["t"]}
                       if s else {})})
    return sorted(out, key=lambda x: x["t"])
