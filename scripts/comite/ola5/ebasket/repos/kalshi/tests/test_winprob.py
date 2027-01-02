import math
import random

from ebball.model.winprob import WinProbModel, fit

Q = {1: 330.0, 2: 350.0, 3: 330.0, 4: 400.0}


def test_basic_shape():
    m = WinProbModel(sigma=0.35, q_len={**Q, 5: 270.0})
    assert m.p_home(0, 600) == 0.5
    assert m.p_home(5, 60) > m.p_home(5, 600) > 0.5          # same lead is worth more late
    assert m.p_home(-3, 0) == 0.0 and m.p_home(1, 0) == 1.0
    assert m.time_remaining(4, 1000) == m.min_tau_s           # floor when Q4 runs long
    assert math.isclose(m.time_remaining(1, 0), sum(Q.values()))
    mu = m.drift(0.7)
    assert math.isclose(m.p_home(0, m.regulation_s, mu), 0.7, abs_tol=1e-9)


def test_fit_recovers_sigma():
    rng = random.Random(1)
    true_sigma = 0.35
    games = []
    for _ in range(400):
        skill = rng.gauss(0, 3)   # per-quarter drift; demeaning should remove it
        games.append({"q_len": dict(Q),
                      "q_diff": {q: skill + rng.gauss(0, true_sigma * math.sqrt(L)) for q, L in Q.items()}})
    m = fit(games)
    assert abs(m.sigma - true_sigma) / true_sigma < 0.08
    assert m.q_len[4] == 400.0


def test_clock_model_shape():
    from ebball.model.winprob import ClockModel
    m = ClockModel(sigma=0.4, beta=0.4, c=2.0)
    assert m.p_home(0, 300) == 0.5
    assert m.p_home(3, 20) > m.p_home(3, 200) > 0.5
    assert 0.5 < m.p_home(0, 1200, m.z0(0.7)) < 0.75           # drift favours the pregame favourite
    assert 0.5 < m.p_home(1, 0) < 1.0                          # c keeps a little doubt at 0.0 (as-of timing)
    assert ClockModel(sigma=0.4).p_home(1, 0) == 1.0


def test_fit_clock_recovers_parameters():
    from ebball.model.winprob import fit_clock
    rng = random.Random(2)
    sigma, beta, c = 0.38, 0.5, 4.0
    rows = []
    for _ in range(3000):
        g = rng.uniform(0, 1200)
        z0 = rng.gauss(0, 1) / math.sqrt(1200)
        rows.append((g, z0, beta * z0 * g + rng.gauss(0, sigma * math.sqrt(g + c))))
    m = fit_clock(rows)
    assert abs(m.sigma - sigma) / sigma < 0.05
    assert abs(m.beta - beta) < 0.25
    assert m.c in (2, 4, 8)
