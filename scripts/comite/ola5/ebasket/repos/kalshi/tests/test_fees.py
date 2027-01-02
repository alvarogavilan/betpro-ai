"""Fee math: Kalshi's quadratic taker fee, rounded up per order."""
import math

import pytest

from ebball.strategy.fees import fee_per_contract, fee_per_contract_fine, fee_unrounded

RATE = 0.07


@pytest.mark.parametrize("px,n,order_fee_c", [
    (0.50, 10, 18),     # 0.07 * 10 * 0.25 = 0.175 -> 18c
    (0.50, 1, 2),       # 0.0175 -> 2c
    (0.05, 10, 4),      # 0.07 * 10 * 0.0475 = 0.03325 -> 4c
    (0.90, 10, 7),      # 0.07 * 10 * 0.09 = 0.063 -> 7c
    (0.01, 1, 1),       # tiny fees still cost a cent
])
def test_cent_rounding_up_per_order(px, n, order_fee_c):
    assert fee_per_contract(px, RATE, n) * n == pytest.approx(order_fee_c / 100)


def test_exact_cent_is_not_rounded_up_further():
    # 0.07 * 20 * 0.5 * 0.5 = 0.35 exactly: float noise must not push it to 36c
    assert fee_per_contract(0.5, RATE, 20) * 20 == pytest.approx(0.35)


def test_rounding_order_never_cheaper_than_unrounded():
    for c in range(1, 100):
        px = c / 100
        for n in (1, 10, 100):
            exact = fee_unrounded(px, RATE)
            assert fee_per_contract(px, RATE, n) >= exact - 1e-12
            assert fee_per_contract_fine(px, RATE, n) >= exact - 1e-12
            assert fee_per_contract(px, RATE, n) >= fee_per_contract_fine(px, RATE, n) - 1e-12


def test_bigger_orders_spread_the_rounding():
    assert fee_per_contract(0.4, RATE, 1) > fee_per_contract(0.4, RATE, 10) >= fee_unrounded(0.4, RATE)


def test_fee_symmetric_and_peaks_at_50c():
    assert fee_unrounded(0.3, RATE) == pytest.approx(fee_unrounded(0.7, RATE))
    assert max(range(1, 100), key=lambda c: fee_unrounded(c / 100, RATE)) == 50
    assert fee_unrounded(0.5, RATE) == pytest.approx(0.0175)


def test_fine_rounding_to_hundredth_of_a_cent():
    f = fee_per_contract_fine(0.37, RATE, 10) * 10
    assert math.isclose(f * 10_000, round(f * 10_000)) and f == pytest.approx(0.1632)
