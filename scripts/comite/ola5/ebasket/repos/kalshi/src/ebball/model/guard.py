"""Entry guard: don't buy right after a market move the model can't explain.

Kalshi's book reacts to a basket ~1.6 s before Kalshi's score feed shows it. In that gap the model, still on the
old score, sees the price of the side that was just scored on fall and calls it cheap
(about 85% of the v3 taker loss in the development study).

Unexplained move of a side over the last window_s = (market price change) - (model probability change), both
for that side. Subtracting the model's change leaves out moves the score and clock explain (time running out
lifts the leader). Market price: the mid (home probability from both markets' mids) when known at both ends, else
the side's ask. An entry is blocked when the unexplained move is <= -threshold (against that side). Once the feed
shows the score, the model moves too, the unexplained move returns to ~0, and entries reopen.

Feed it one update per decision step (backtest rows, or live book updates), then ask blocked(t, side).
"""

from __future__ import annotations

from collections import deque


class MoveGuard:
    def __init__(self, window_s: float, threshold: float, max_gap_s: float = 2.0):
        self.w = int(window_s * 1000)
        self.x = threshold
        self.gap = int(max_gap_s * 1000)
        self.hist: deque = deque()   # (t, mid_home, ask_home, ask_away, p_home)

    def update(self, t: int, mid_home: float | None, ask_home: float | None, ask_away: float | None,
               p_home: float) -> None:
        self.hist.append((t, mid_home, ask_home, ask_away, p_home))
        while len(self.hist) >= 2 and self.hist[1][0] <= t - self.w:
            self.hist.popleft()      # keep the latest update at or before t - window as hist[0]

    @staticmethod
    def _price(e: tuple, side: str) -> tuple[float | None, float | None]:
        mid = e[1] if side == "home" else (None if e[1] is None else 1 - e[1])
        return mid, (e[2] if side == "home" else e[3])

    def unexplained(self, t: int, side: str) -> float | None:
        """Unexplained move of `side` over the last window (+ = toward that side). None if not measurable:
        no update near t - window, or no price at both ends."""
        if len(self.hist) < 2:
            return None
        then, now = self.hist[0], self.hist[-1]
        if now[0] != t or not (t - self.w - self.gap <= then[0] <= t - self.w):
            return None
        (m1, a1), (m0, a0) = self._price(now, side), self._price(then, side)
        if m1 is not None and m0 is not None:
            dm = m1 - m0
        elif a1 is not None and a0 is not None:
            dm = a1 - a0
        else:
            return None
        dp = (now[4] - then[4]) * (1 if side == "home" else -1)
        return dm - dp

    def blocked(self, t: int, side: str) -> bool:
        u = self.unexplained(t, side)
        return u is not None and u <= -self.x
