"""The v3 taker entry rule, one game at a time. The backtest (ebball.backtest.replay, analysis/v3_study.py) and
the paper trader (ebball.paper.trader) both step through it, so they decide the same way.

Call step() once per decision row: Q4 or overtime, as-of game seconds left <= fine_g_s (the guard needs the
seconds before the trading window). An entry needs:
  - as-of game seconds left <= late_g_s
  - model P(side) - ask - fee >= ev_min (fee rounded up per order of n contracts)
  - >= n contracts at the ask (an unknown size counts as enough, as in the backtest)
  - if there is a guard: no unexplained market move of >= guard.x against that side over the last guard.w
Home is checked before away. The caller stops after the first entry (one entry per game).
"""

from __future__ import annotations


from ebball.model.guard import MoveGuard
from ebball.model.winprob import ClockModel
from ebball.strategy.fees import fee_per_contract


class EntryRule:
    def __init__(self, model: ClockModel, p0: float, ev_min: float, n: int, fee_rate: float, late_g_s: float,
                 guard: MoveGuard | None = None):
        self.model, self.z0 = model, model.z0(p0)
        self.ev_min, self.n, self.rate, self.late = ev_min, n, fee_rate, late_g_s
        self.guard = guard
        self.blocked: list[dict] = []     # candidates the guard stopped
        self.unmeasured = 0               # candidates the guard couldn't measure (let through)

    def p_home(self, d: int, g: float) -> float:
        return self.model.p_home(d, g, self.z0)

    def step(self, t: int, g: float, d: int, mkt: float | None, bh: float | None, sh: float | None,
             ba: float | None, sa: float | None) -> dict | None:
        """One decision row. Returns the entry {t, side, px, sz, fee, p, ev, u} or None."""
        ph = self.p_home(d, g)
        if self.guard is not None:
            self.guard.update(t, mkt, bh, ba, ph)
        if g > self.late:
            return None
        for side, px, sz, p_side in (("home", bh, sh, ph), ("away", ba, sa, 1 - ph)):
            if px is None or px >= 1 or (sz is not None and sz < self.n):
                continue
            fee = fee_per_contract(px, self.rate, self.n)
            ev = p_side - px - fee
            if ev < self.ev_min:
                continue
            cand = {"t": t, "side": side, "px": px, "sz": sz, "fee": fee, "p": p_side, "ev": ev, "u": None}
            if self.guard is not None:
                u = self.guard.unexplained(t, side)
                cand["u"] = u
                self.unmeasured += u is None
                if u is not None and u <= -self.guard.x:
                    self.blocked.append(cand)
                    continue
            return cand
        return None
