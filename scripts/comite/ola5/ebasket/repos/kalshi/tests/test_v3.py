from analysis.v3_study import strategy
from ebball.backtest.samples import end_margin, in_window, stage_of
from ebball.strategy.fees import fee_per_contract

C = {"order_contracts": 10, "taker_fee_rate": 0.07, "late_g_s": 100}


def _row(q=4, g=60.0, gh=60.0, bh=0.70, sh=50, ba=0.32, sa=50, d=3):
    return {"t": 0, "q": q, "g": g, "gh": gh, "fq": q, "fe": 0, "d": d, "mkt": 0.7, "bh": bh, "sh": sh, "ba": ba,
            "sa": sa}


def test_end_margin_regulation_and_overtime():
    reg = {"periods": [1, 2, 3, 4], "final": 5}
    ot = {"periods": [1, 2, 3, 4, 5], "final": -2}
    assert end_margin(reg, 4) == 5
    assert end_margin(ot, 3) == 0 and end_margin(ot, 4) == 0     # regulation ended tied
    assert end_margin(ot, 5) == -2


def test_windows_and_stages():
    assert in_window(_row(q=2), "all", 100) and not in_window(_row(q=2), "q4", 100)
    assert in_window(_row(q=4, g=200), "q4", 100) and not in_window(_row(q=4, g=200), "late", 100)
    assert in_window(_row(q=5, g=100), "late", 100)
    assert stage_of(_row(q=4, gh=100), 100) == "late" and stage_of(_row(q=4, gh=200), 100) == "q4"
    assert stage_of(_row(q=4, gh=None), 100) == "q4" and stage_of(_row(q=3), 100) == "early"


def test_fee_rounds_up_per_order():
    assert fee_per_contract(0.70, 0.07, 10) == 0.015          # 0.07*10*0.7*0.3 = $0.147 -> $0.15 / 10
    assert fee_per_contract(0.50, 0.07, 1) == 0.02            # $0.0175 -> $0.02


def test_strategy_first_qualifying_row_only():
    games = {"A": {"y": 1}, "B": {"y": 0}}
    preds = {
        # A: home ask 70c, model 75% -> EV 75 - 70 - 1.5 = 3.5c >= 2c: buy home at the second row
        "A": [(_row(g=200), 0.99), (_row(), 0.75), (_row(), 0.99)],
        # B: model 80% but only 5 contracts at the ask -> no trade; away side not worth it
        "B": [(_row(sh=5), 0.80)],
    }
    tr = strategy(preds, games, C, 0.02)
    assert list(tr) == ["A"]
    assert abs(tr["A"]["pnl"] - (1 - 0.70 - 0.015)) < 1e-9


def test_guarded_trade_blocks_entry_after_unexplained_drop():
    from analysis.v3_study import guarded_trade
    from ebball.model.guard import MoveGuard
    from ebball.model.winprob import ClockModel
    m = ClockModel(sigma=0.4)
    # home +3, 40 s left: model ~88%, market agrees. The market drops home 88 -> 72c in 3 s (basket the feed hasn't shown), then
    # the feed shows it at +4 s (d 3 -> 1).
    mk = [0.88, 0.88, 0.88, 0.80, 0.75, 0.72, 0.72, 0.72, 0.72, 0.72, 0.72, 0.72]
    d = [3, 3, 3, 3, 3, 3, 3, 1, 1, 1, 1, 1]
    fine = [{"t": i * 1000, "q": 4, "g": 40.0 - i, "d": d[i], "mkt": mk[i], "bh": mk[i] + 0.01, "sh": 50,
             "ba": 1 - mk[i] + 0.01, "sa": 50} for i in range(len(mk))]
    G = {"p0": 0.5, "y": 0, "fine": fine}
    c = {"order_contracts": 10, "taker_fee_rate": 0.07, "late_g_s": 100}
    tr, blocked, _ = guarded_trade(G, m, c, 0.02)
    assert tr["side"] == "home" and tr["t"] == 3000 and tr["next5"] == -2          # no guard: buys the drop
    tr2, blocked2, _ = guarded_trade(G, m, c, 0.02, MoveGuard(3, 0.03))
    assert blocked2 and blocked2[0]["t"] == 3000
    assert tr2 is None or tr2["t"] > 3000
