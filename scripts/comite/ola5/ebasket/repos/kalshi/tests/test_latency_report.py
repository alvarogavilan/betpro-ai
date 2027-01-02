import json

from analysis.legacy.latency import score_obs, spreads
from ebball.data.games import load_game

CFG = {"move_threshold_c": 1.0, "pre_ref_s": 3.0, "search_before_s": 3.0, "search_after_s": 15.0,
       "isolate_s": 8.0, "study_offsets_s": [-1, 0, 1], "trade_bins_s": [-5, 15], "spread_sample_s": 1.0}
EV = "KXEBASKETBALLGAME-X"


def _ws(t, typ, body):
    return {"kind": "ws", "t_recv": t, "msg": {"type": typ, "msg": body}}


def _write(tmp_path, move_at):
    """Home market HOME at 0.49/0.51; home scores at t=10_000; book lifts at `move_at`."""
    recs = [
        {"kind": "session_start", "t": 0, "event_ticker": EV,
         "milestone_details": {"home_team_name": "H", "away_team_name": "A"},
         "markets": [{"ticker": EV + "-HOME", "yes_sub_title": "H"}, {"ticker": EV + "-AWAY", "yes_sub_title": "A"}]},
        _ws(1000, "orderbook_snapshot", {"market_ticker": EV + "-HOME",
                                         "yes_dollars_fp": [["0.4900", "10"]], "no_dollars_fp": [["0.4900", "10"]]}),
        _ws(1000, "orderbook_snapshot", {"market_ticker": EV + "-AWAY",
                                         "yes_dollars_fp": [["0.4900", "10"]], "no_dollars_fp": [["0.4900", "10"]]}),
        {"kind": "state", "t": 2000, "from": "pregame", "to": "live"},
        # home market: ask 0.51 -> 0.55 (no bid 0.49 removed, 0.45 added); away: yes bid 0.49 -> 0.45
        _ws(move_at, "orderbook_delta", {"market_ticker": EV + "-HOME", "side": "no", "price_dollars": "0.4500", "delta_fp": "5"}),
        _ws(move_at, "orderbook_delta", {"market_ticker": EV + "-HOME", "side": "no", "price_dollars": "0.4900", "delta_fp": "-10"}),
        _ws(move_at, "orderbook_delta", {"market_ticker": EV + "-AWAY", "side": "yes", "price_dollars": "0.4500", "delta_fp": "5"}),
        _ws(move_at, "orderbook_delta", {"market_ticker": EV + "-AWAY", "side": "yes", "price_dollars": "0.4900", "delta_fp": "-10"}),
        {"kind": "score_event", "t_recv": 10_000, "t_prev_recv": 9_750, "type": "score_change",
         "team": "home", "points": 2, "home": 2, "away": 0, "period": 1},
    ]
    recs.sort(key=lambda r: r.get("t_recv", r.get("t", 0)))
    p = tmp_path / "g.jsonl"
    p.write_text("\n".join(json.dumps(r) for r in recs) + "\n{partial")
    return p


def test_market_moves_before_we_see_score(tmp_path):
    g = load_game(_write(tmp_path, move_at=8_500))
    assert g.mode == "ws" and g.side[EV + "-HOME"] == "home"
    rows = {r["market"]: r for r in score_obs(g, CFG)}
    home, away = rows[EV + "-HOME"], rows[EV + "-AWAY"]
    assert home["sign"] == 1 and away["sign"] == -1
    assert home["stale_lag_ms"] == -1500 and away["stale_lag_ms"] == -1500
    assert home["mid_lag_ms"] == -1500
    assert home["study"]["0"] == 2.0 and away["study"]["0"] == 2.0  # mid 0.50 -> 0.52 / 0.50 -> 0.48


def test_market_moves_after(tmp_path):
    rows = score_obs(load_game(_write(tmp_path, move_at=10_400)), CFG)
    assert all(r["stale_lag_ms"] == 400 for r in rows)
    assert all(r["study"]["-1"] == 0.0 for r in rows)


def test_spread_by_state(tmp_path):
    s = spreads(load_game(_write(tmp_path, move_at=10_400)), CFG)
    assert s["pregame"][0] == 2.0
