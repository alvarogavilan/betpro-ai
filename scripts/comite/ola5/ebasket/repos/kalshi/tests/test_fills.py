"""Fill logic: buy at the ask (or 1 - the other market's bid), never the mid; size as displayed at t."""
from pathlib import Path

from ebball.backtest.replay import run_rule
from ebball.data.games import Book, Game, Series
from ebball.model.winprob import ClockModel
from ebball.strategy.fills import buy
from ebball.strategy.rule import EntryRule


def _game(home_quotes, away_quotes):
    """home/away quotes: [(t, bid, ask, (bid_size, ask_size)), ...]"""
    g = Game(path=Path("x"), event="EV", side={"H": "home", "A": "away"})
    for tk, q in (("H", home_quotes), ("A", away_quotes)):
        s = Series()
        for t, b, a, sz in q:
            s.add(t, b, a, sz)
        g.series[tk] = s
    return g


def test_buys_cheapest_route_to_home_exposure():
    # home YES ask 0.62 vs selling away YES at bid 0.40 -> cost 0.60: the away route is cheaper
    g = _game([(0, 0.58, 0.62, (5, 8))], [(0, 0.40, 0.44, (30, 4))])
    assert buy(g, 10, "home") == (0.60, 30)
    assert buy(g, 10, "away") == (0.42, 5)          # 1 - home bid 0.58 = 0.42 beats the away ask 0.44


def test_uses_only_quotes_received_by_t():
    g = _game([(0, 0.50, 0.55, (10, 10)), (100, 0.70, 0.72, (10, 3))], [(0, 0.20, 0.48, (10, 10))])   # away route costs 0.80
    assert buy(g, 99, "home")[0] == 0.55             # the move at t=100 isn't visible at 99
    assert buy(g, 100, "home") == (0.72, 3)
    assert buy(g, -1, "home") == (None, None)        # nothing received yet


def test_never_the_mid():
    g = _game([(0, 0.40, 0.60, (10, 10))], [(0, None, None, (None, None))])
    px, _ = buy(g, 1, "home")
    assert px == 0.60 and px != 0.50


def test_book_top_and_sizes_after_deltas():
    b = Book()
    b.snapshot([["0.40", "5"], ["0.41", "7"]], [["0.55", "3"], ["0.57", "9"]])
    assert b.top() == (0.41, 0.43) and b.top_sizes() == (7.0, 9.0)


def _rule(n=10):
    m = ClockModel(sigma=0.4, beta=0.4, c=8)
    return EntryRule(m, 0.5, 0.02, n, 0.07, 100, None)


def test_rule_needs_size_at_the_ask():
    # home up 6 with 20 s left: the model is near-certain, so a 60c ask is far above the EV bar
    assert _rule(10).step(0, 20.0, 6, 0.6, 0.60, 9.0, 0.42, 50.0) is None        # only 9 at the ask
    e = _rule(10).step(0, 20.0, 6, 0.6, 0.60, 10.0, 0.42, 50.0)
    assert e and e["side"] == "home" and e["px"] == 0.60 and e["sz"] == 10.0


def test_rule_waits_for_the_window_and_pays_the_fee():
    r = _rule()
    assert r.step(0, 130.0, 6, 0.6, 0.60, 100.0, 0.42, 100.0) is None              # before the late window
    e = r.step(1000, 90.0, 6, 0.6, 0.60, 100.0, 0.42, 100.0)
    assert e and abs(e["fee"] - 0.017) < 1e-12          # 0.07 * 10 * 0.6 * 0.4 = 16.8c -> 17c per order -> 1.7c each
    assert abs(e["ev"] - (e["p"] - e["px"] - e["fee"])) < 1e-9


def test_replay_settles_on_the_outcome():
    rows = [{"t": 1000 * i, "q": 4, "g": 99.0 - i, "d": 6, "mkt": 0.6, "bh": 0.60, "sh": 100.0, "ba": 0.42, "sa": 100.0}
            for i in range(3)]
    G = {"event": "EV", "p0": 0.5, "y": 0, "fine": rows}
    t = run_rule(G, ClockModel(sigma=0.4, beta=0.4, c=8), 0.02, 10, 0.07, 100)
    assert t["side"] == "home" and t["t"] == 0 and t["win"] == 0
    assert abs(t["pnl"] - (0 - t["px"] - t["fee"])) < 1e-12
    assert t["later"][1] == (0.60, 100.0)
