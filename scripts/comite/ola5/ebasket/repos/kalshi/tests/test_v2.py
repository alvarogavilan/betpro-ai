import math
import random

from ebball.data.games import Book, Series
from ebball.strategy.fees import fee_per_contract
from ebball.model.winprob import WinProbModel, WinProbModelV2, fit_sigma_curve

Q = {1: 330.0, 2: 350.0, 3: 330.0, 4: 373.0, 5: 240.0}


def test_v2_with_a0_equals_v1():
    v1 = WinProbModel(sigma=0.35, q_len=Q)
    v2 = WinProbModelV2(sigma=0.35, q_len=Q, a=0.0)
    for d, tau in [(0, 600), (3, 60), (-5, 20), (10, 1000)]:
        assert math.isclose(v1.p_home(d, tau, 0.002), v2.p_home(d, tau, 0.002))
    assert math.isclose(v1.drift(0.7), v2.drift(0.7))


def test_v2_shrinks_late_variance():
    v2 = WinProbModelV2(sigma=0.35, q_len=Q, a=0.5, b=40)
    assert v2.var(20) < 0.35 ** 2 * 20
    assert math.isclose(v2.var(2000), 0.35 ** 2 * 2000, rel_tol=1e-9)
    assert v2.p_home(2, 20) > WinProbModel(sigma=0.35, q_len=Q).p_home(2, 20)


def test_fit_sigma_curve_recovers_params():
    rng = random.Random(3)
    true = WinProbModelV2(sigma=0.34, q_len=Q, a=0.45, b=60)
    rows = []
    for _ in range(6000):
        r = rng.uniform(1, 1400)
        rows.append({"r": r, "resid": rng.gauss(0, math.sqrt(true.var(r)))})
    s, a, b = fit_sigma_curve(rows)
    assert abs(s - 0.34) < 0.02
    assert abs(a - 0.45) <= 0.15
    assert 30 <= b <= 120


def test_fee_rounds_up_per_order():
    assert math.isclose(fee_per_contract(0.50, 0.07, 1), 0.02)      # 1.75c -> 2c
    assert math.isclose(fee_per_contract(0.50, 0.07, 10), 0.018)    # 17.5c -> 18c / 10
    assert math.isclose(fee_per_contract(0.97, 0.07, 1), 0.01)      # 0.2c -> 1c


def test_book_sizes_tracked():
    b = Book()
    b.snapshot([["0.40", "5"], ["0.41", "7"]], [["0.55", "3"], ["0.57", "9"]])
    assert b.top() == (0.41, 0.43) and b.top_sizes() == (7.0, 9.0)
    s = Series()
    s.add(1, *b.top(), b.top_sizes())
    b.delta("no", "0.57", "-4")            # size at the ask drops, price unchanged
    s.add(2, *b.top(), b.top_sizes())
    assert len(s.t) == 1 and s.sizes_at(2) == (7.0, 5.0) and s.sizes_at(1) == (7.0, 9.0)


