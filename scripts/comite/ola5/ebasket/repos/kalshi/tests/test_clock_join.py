import json
from pathlib import Path

from ebball.clock.join import Channel, game_channel, load_meta
from ebball.data.games import Game


def test_channel_drops_readings_from_before_a_clock_set_back():
    ch = Channel()
    ch.conns.append("ch1:0")
    for t in (1000, 2000, 10_000_000, 10_001_000):      # last two written with the clock 3 h fast
        ch.add(t, t, 100.0)
    ch.add(3000, 3000, 99.0)                            # clock corrected: back 3 h
    assert list(ch.t) == [1000, 2000, 3000]
    assert [r.clock for r in ch.between(0, 5000)] == [100.0, 100.0, 99.0]


def test_channel_majority():
    g = Game(path=Path("x"), event="EV")
    cmap = {"EV": [(1, "ch2"), (2, "ch2"), (3, "ch1")]}
    assert game_channel(g, cmap) == "ch2"
    assert game_channel(g, {}) is None


def test_load_meta_skips_book_and_caches(tmp_path):
    recs = [
        {"kind": "session_start", "t": 1, "event_ticker": "EV", "start_date": "2026-12-05T19:04:00Z"},
        {"kind": "ws", "t_recv": 2, "msg": {"type": "orderbook_delta"}},
        {"kind": "score_event", "t_recv": 10, "type": "period_start", "period": 1},
        {"kind": "score_event", "t_recv": 20, "type": "score_change", "team": "home", "points": 2,
         "home": 2, "away": 0, "period": 1},
        {"kind": "state", "t": 21, "from": "pregame", "to": "live"},
        {"kind": "score_event", "t_recv": 30, "type": "status_change", "from": "live", "to": "closed"},
    ]
    p = tmp_path / "EV.jsonl"
    p.write_text("".join(json.dumps(r, separators=(",", ":")) + "\n" for r in recs), encoding="utf-8")
    import os
    os.utime(p, (0, 0))                                 # old file: finished game, gets cached
    cache = tmp_path / "cache"
    for _ in range(2):                                  # second load comes from the cache
        g = load_meta(p, cache)
        assert (g.event, g.start_date, g.period_starts, g.t_end) == ("EV", "2026-12-05T19:04:00Z", {1: 10}, 30)
        assert g.scores == [{"t_recv": 20, "home": 2, "away": 0}]
        assert g.states == [(21, "live")]
    assert (cache / "EV.json").exists()
