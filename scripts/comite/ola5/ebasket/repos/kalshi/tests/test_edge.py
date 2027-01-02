"""Chance-of-an-edge statistics (same math as the live dashboard panel)."""
import json
import math

from ebball.backtest.edge import edge_stats, load_trades


def _settled(pnl, k, fee=0.01):
    return {"rule": "no_guard", "settled": True, "t_settle": 1000 + k, "pnl": pnl, "fee": fee, "win": int(pnl > 0),
            "px": 0.4, "p": 0.47, "ev": 0.05}


def test_edge_stats():
    pnl = [0.55, -0.42, 0.61, -0.38, -0.45, 0.58, -0.41, 0.6, -0.39, 0.57, -0.44, 0.59]
    tr = [_settled(x, k) for k, x in enumerate(pnl)] + [{"rule": "no_guard", "settled": False}]
    e = edge_stats(tr, prior_sd_c=3, thresholds_c=(1, 3, 5), min_trades=10)
    n = len(pnl)
    m = sum(pnl) / n
    sd = math.sqrt(sum((x - m) ** 2 for x in pnl) / (n - 1))
    se = sd / math.sqrt(n)
    phi = lambda z: 0.5 * (1 + math.erf(z / math.sqrt(2)))     # noqa: E731
    assert e["n"] == n and abs(e["mean"] - m) < 1e-12 and abs(e["p"] - phi(m / se)) < 1e-12
    assert [a["c"] for a in e["above"]] == [0.01, 0.03, 0.05]
    ps = [e["p"]] + [a["p"] for a in e["above"]]
    assert ps == sorted(ps, reverse=True)                          # higher bar, lower chance
    w = 0.03 ** 2 / (0.03 ** 2 + se ** 2)                          # normal(0, 3c) prior shrinks toward 0
    assert abs(e["mean_prior"] - w * m) < 1e-12 and abs(e["p_prior"] - phi(w * m / (math.sqrt(w) * se))) < 1e-12
    assert 0.5 < e["p_prior"] < e["p"]
    assert e["mean_pre_fee"] > e["mean"] and e["p_pre_fee"] > e["p"]  # fee added back
    assert abs(e["ci90"][0] - (m - 1.6448536269514722 * se)) < 1e-12
    assert e["n_needed"] == math.ceil((1.6448536269514722 * sd / m) ** 2)
    assert [s["k"] for s in e["series"]] == [10, 11, 12] and abs(e["series"][-1]["p"] - e["p"]) < 1e-9
    assert e["win_rate"] == 0.5 and abs(e["avg_model_ev"] - 0.05) < 1e-12


def test_edge_stats_too_few_and_losing():
    assert edge_stats([_settled(0.5, 0)])["n"] == 1 and "p" not in edge_stats([_settled(0.5, 0)])
    e = edge_stats([_settled(x, k) for k, x in enumerate([-0.4, 0.3, -0.5])], min_trades=10)
    assert e["p"] < 0.5 and e["n_needed"] is None and e["series"] == []


def test_load_trades_joins_and_filters(tmp_path):
    p = tmp_path / "trades.jsonl"
    rows = [{"kind": "entry", "rule": "no_guard", "event": "E1", "t": 1, "px": 0.4, "fee": 0.017},
            {"kind": "entry", "rule": "main", "event": "E1", "t": 1, "px": 0.4, "fee": 0.017},
            {"kind": "settle", "rule": "no_guard", "event": "E1", "t": 9, "win": 1, "pnl": 0.583, "pnl_usd": 5.83,
             "final_h": 60, "final_a": 50, "px_1s": 0.4},
            {"kind": "entry", "rule": "no_guard", "event": "E2", "t": 20, "px": 0.3, "fee": 0.015}]
    p.write_text("\n".join(json.dumps(r) for r in rows) + "\n{partial", encoding="utf-8")
    tr = load_trades(p, "no_guard")
    assert [(t["event"], t["settled"]) for t in tr] == [("E1", True), ("E2", False)] and tr[0]["t_settle"] == 9
