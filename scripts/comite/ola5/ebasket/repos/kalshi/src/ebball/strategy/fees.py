"""Kalshi taker fees for this series.

GET /series/KXEBASKETBALLGAME reports fee_type "quadratic" with multiplier 1: for C contracts at price P the
fee is 0.07 x C x P x (1 - P), rounded UP per order. Kalshi rounds to the cent for most accounts and to $0.0001
for some (docs.kalshi.com, getting_started/fee_rounding). The backtest and the paper trader use cent rounding,
the more expensive case.
"""

from __future__ import annotations

import math


def fee_per_contract(px: float, rate: float, n: int) -> float:
    """Fee per contract for an order of n contracts at px, the order's fee rounded up to the cent."""
    return math.ceil(rate * n * px * (1 - px) * 100 - 1e-9) / 100 / n


def fee_per_contract_fine(px: float, rate: float, n: int) -> float:
    """The same, with the order's fee rounded up to $0.0001 (the finer rounding some accounts get)."""
    return math.ceil(rate * n * px * (1 - px) * 10_000 - 1e-9) / 10_000 / n


def fee_unrounded(px: float, rate: float) -> float:
    """Fee per contract before rounding (what v1's backtest charged)."""
    return rate * px * (1 - px)
