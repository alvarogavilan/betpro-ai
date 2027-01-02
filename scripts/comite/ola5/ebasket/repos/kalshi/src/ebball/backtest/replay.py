"""Replay the entry rule over a game's cached 1 s rows: the backtest's trade for that game, if any.

Steps the same EntryRule the paper trader uses (ebball.strategy.rule), row by row, and stops at the first entry
(one trade per game, held to the end). Also records the ask 1 / 2 / 5 s later, to price a slower fill.
"""

from __future__ import annotations

from ebball.model.winprob import ClockModel
from ebball.strategy.rule import EntryRule


def run_rule(G: dict, model: ClockModel, ev_min: float, n: int, fee_rate: float, late_g: float,
             guard=None) -> dict | None:
    """First qualifying entry on G["fine"] (no guard unless one is passed), settled on G["y"] (home won)."""
    rule = EntryRule(model, G["p0"], ev_min, n, fee_rate, late_g, guard)
    rows = G["fine"]
    for i, r in enumerate(rows):
        e = rule.step(r["t"], r["g"], r["d"], r["mkt"], r["bh"], r["sh"], r["ba"], r["sa"])
        if e:
            win = G["y"] if e["side"] == "home" else 1 - G["y"]
            k, ks = ("bh", "sh") if e["side"] == "home" else ("ba", "sa")
            later = {}
            for dt in (1, 2, 5):
                j = next((j for j in range(i, len(rows)) if rows[j]["t"] >= r["t"] + dt * 1000), None)
                later[dt] = (rows[j][k], rows[j][ks]) if j is not None else (None, None)
            return {"event": G["event"], "t": e["t"], "side": e["side"], "px": e["px"], "sz": e["sz"], "fee": e["fee"],
                    "p": e["p"], "ev": e["ev"], "win": win, "pnl": win - e["px"] - e["fee"], "g": r["g"],
                    "mkt": r["mkt"], "later": later}
    return None
