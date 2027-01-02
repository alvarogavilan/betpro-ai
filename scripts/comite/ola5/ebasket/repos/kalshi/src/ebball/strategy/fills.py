"""Fill logic: the cheapest executable price (and the size there) to buy one side's win exposure at t.

Home-win exposure = buy the home market's YES at its ask, or sell the away market's YES at its bid
(cost 1 - bid). Never the mid. The size is the displayed size at that level, as received by t.
"""

from __future__ import annotations

from ebball.data.games import Game


def buy(g: Game, t: int, side: str) -> tuple[float | None, float | None]:
    """Cheapest price + size to buy `side`-wins exposure at t."""
    best = (None, None)
    for tk, s in g.side.items():
        ser = g.series.get(tk)
        if ser is None:
            continue
        b, a = ser.at(t)
        bsz, asz = ser.sizes_at(t)
        if s == side and a is not None and (best[0] is None or a < best[0]):
            best = (a, asz)
        if s != side and b is not None and (best[0] is None or 1 - b < best[0]):
            best = (round(1 - b, 4), bsz)
    return best
