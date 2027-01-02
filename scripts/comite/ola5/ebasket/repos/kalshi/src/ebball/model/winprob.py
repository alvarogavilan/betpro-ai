"""Win probability from score difference and time remaining (Brownian-motion model).

Final margin D_T = D_t + mu * tau + sigma * sqrt(tau) * Z, so
    P(home wins) = Phi((D_t + mu * tau) / (sigma * sqrt(tau)))
with D = home - away, tau = seconds of *real* time remaining (no game clock in the feed),
sigma = points per sqrt(second), mu = per-game drift implied by the pregame price
(Stern 1994): Phi(mu * T / (sigma * sqrt(T))) = p0.
"""

from __future__ import annotations

import math
import statistics
from dataclasses import dataclass, field
from statistics import NormalDist

_N = NormalDist()


@dataclass
class WinProbModel:
    sigma: float                                   # points / sqrt(s)
    q_len: dict[int, float] = field(default_factory=dict)  # median real seconds per period; 5 = any OT
    min_tau_s: float = 15.0

    @property
    def regulation_s(self) -> float:
        return sum(self.q_len[q] for q in (1, 2, 3, 4))

    def time_remaining(self, period: int, elapsed_s: float) -> float:
        if period > 4:
            return max(self.q_len[5] - elapsed_s, self.min_tau_s)
        rest = sum(self.q_len[q] for q in range(period + 1, 5))
        return max(self.q_len[period] - elapsed_s, self.min_tau_s) + rest

    def drift(self, p0: float) -> float:
        p0 = min(max(p0, 0.01), 0.99)
        return self.sigma * _N.inv_cdf(p0) / math.sqrt(self.regulation_s)

    def p_home(self, diff: float, tau: float, mu: float = 0.0) -> float:
        if tau <= 0:
            return 1.0 if diff > 0 else 0.0 if diff < 0 else 0.5
        return _N.cdf((diff + mu * tau) / (self.sigma * math.sqrt(tau)))


def fit(games: list[dict], min_tau_s: float = 15.0) -> WinProbModel:
    """games: [{"q_len": {period: seconds}, "q_diff": {period: home-away points in that period}}].

    sigma^2 = within-game variance of per-quarter margin change / mean quarter length.
    Within-game demeaning removes skill drift, which would otherwise inflate sigma.
    """
    lens: dict[int, list[float]] = {}
    for g in games:
        for q, s in g["q_len"].items():
            lens.setdefault(min(q, 5), []).append(s)
    q_len = {q: statistics.median(v) for q, v in lens.items()}
    q_len.setdefault(5, 0.75 * q_len.get(4, 300))

    num = den = 0.0
    for g in games:
        d = [g["q_diff"][q] for q in (1, 2, 3, 4) if q in g["q_diff"]]
        L = [g["q_len"][q] for q in (1, 2, 3, 4) if q in g["q_diff"]]
        if len(d) < 2:
            continue
        num += statistics.variance(d) * (len(d) - 1)
        den += statistics.mean(L) * (len(d) - 1)
    return WinProbModel(sigma=math.sqrt(num / den), q_len=q_len, min_tau_s=min_tau_s)


# ---------------------------------------------------------------- v2

@dataclass
class WinProbModelV2(WinProbModel):
    """v1 with late-game variance shrinkage.

    Remaining-margin variance V(tau) = sigma^2 * tau * (1 - a * exp(-tau / b))^2.
    a = 0 gives v1. Measured in real time, the margin swings less in the last ~minute
    (more stoppages).
    """
    a: float = 0.0
    b: float = 60.0

    def var(self, tau: float) -> float:
        g = 1 - self.a * math.exp(-tau / self.b)
        return self.sigma ** 2 * tau * g * g

    def drift(self, p0: float) -> float:
        p0 = min(max(p0, 0.01), 0.99)
        T = self.regulation_s
        return math.sqrt(self.var(T)) * _N.inv_cdf(p0) / T

    def p_home(self, diff: float, tau: float, mu: float = 0.0) -> float:
        if tau <= 0:
            return 1.0 if diff > 0 else 0.0 if diff < 0 else 0.5
        return _N.cdf((diff + mu * tau) / math.sqrt(self.var(tau)))


def fit_sigma_curve(rows: list[dict], a_grid=None, b_grid=None) -> tuple[float, float, float]:
    """Max-likelihood (sigma, a, b) from rows {"r": real seconds left, "resid": final-margin residual}.

    resid ~ N(0, V(r)). For fixed (a, b) the sigma MLE is closed-form; (a, b) by grid search.
    Rows overlap in time (estimating equations, not independent): use for point estimates,
    and get uncertainty by resampling games.
    """
    a_grid = a_grid or [i / 20 for i in range(0, 19)]            # 0 .. 0.9
    b_grid = b_grid or [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360]
    best = None
    for a in a_grid:
        for b in b_grid:
            g2 = [(1 - a * math.exp(-x["r"] / b)) ** 2 * x["r"] for x in rows]
            if min(g2) <= 0:
                continue
            s2 = statistics.mean(x["resid"] ** 2 / v for x, v in zip(rows, g2))
            ll = -0.5 * sum(math.log(s2 * v) for v in g2) - 0.5 * len(rows)
            if best is None or ll > best[0]:
                best = (ll, math.sqrt(s2), a, b)
    return best[1], best[2], best[3]


# ---------------------------------------------------------------- v3: game clock

@dataclass
class ClockModel:
    """Win probability on the game clock (ebball.clock.game_time).

    Margin still to come, to the end of regulation (or of the current overtime period):
        N(beta * z0 * g, sigma^2 * (g + c))
    g     game seconds left (regulation: clock + later quarters; overtime: the OT clock)
    z0    team strength from the pregame home probability p0: Phi^-1(p0) / sqrt(regulation game seconds)
    sigma points per sqrt(game second)
    beta  drift scale (Stern's formula would give beta = whole-game sigma)
    c     variance (in game seconds) that doesn't shrink with the clock: clock-timing error of the
          as-of clock, free throws with the clock stopped at the end
    P(home wins) = Phi((D + beta * z0 * g) / (sigma * sqrt(g + c))); a tie at the end of regulation goes to
    overtime, which the continuous normal treats as ~50/50.
    """
    sigma: float
    beta: float = 0.0
    c: float = 0.0
    reg_s: float = 1200.0

    def z0(self, p0: float) -> float:
        p0 = min(max(p0, 0.01), 0.99)
        return _N.inv_cdf(p0) / math.sqrt(self.reg_s)

    def p_home(self, diff: float, g: float, z0: float = 0.0) -> float:
        g = max(g, 0.0)
        v = self.sigma ** 2 * (g + self.c)
        if v <= 0:
            return 1.0 if diff > 0 else 0.0 if diff < 0 else 0.5
        return _N.cdf((diff + self.beta * z0 * g) / math.sqrt(v))


def fit_clock(rows: list[tuple[float, float, float]], c_grid=(0.25, 0.5, 1, 2, 4, 8, 16, 32, 64),
              reg_s: float = 1200.0) -> ClockModel:
    """Maximum likelihood (sigma, beta, c) from rows (g, z0, resid), resid = margin at the end of the
    period being played (regulation / this OT) minus the margin now.

    For a fixed c it's weighted least squares: weights w = 1 / (g + c), beta = sum(w x r) / sum(w x^2) with
    x = z0 * g, sigma^2 = mean(w (r - beta x)^2). c by grid search. Rows from one game overlap in time, so
    this is a pseudo-likelihood: fine for point estimates, not for standard errors."""
    best = None
    for c in c_grid:
        sxx = sxr = 0.0
        ws = []
        for g, z0, r in rows:
            w = 1.0 / (max(g, 0.0) + c)
            x = z0 * g
            ws.append((w, x, r))
            sxx += w * x * x
            sxr += w * x * r
        beta = sxr / sxx if sxx > 0 else 0.0
        s2 = sum(w * (r - beta * x) ** 2 for w, x, r in ws) / len(ws)
        ll = -0.5 * sum(math.log(s2 / w) + 1 for w, _, _ in ws)
        if best is None or ll > best[0]:
            best = (ll, math.sqrt(s2), beta, c)
    return ClockModel(sigma=best[1], beta=best[2], c=best[3], reg_s=reg_s)
