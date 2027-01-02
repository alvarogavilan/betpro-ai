import asyncio

import httpx
import pytest

from ebball.collector.score_feed import (LiveDataFeed, ScoreState, content_key, detect_events,
                            extract_items, parse_details)
from ebball.util import load_config

V1_SAMPLE = {"live_datas": [{"type": "esports_match", "milestone_id": "m1", "details": {
    "away_periods": {"period_1": 14, "period_2": 17, "period_3": 13}, "away_score": 44,
    "game": "eBasketball", "havik": {"match_urn": "od:match:3447059", "status": "live"},
    "home_periods": {"period_1": 16, "period_2": 18, "period_3": 13}, "home_score": 47,
    "is_live": True, "last_updated_ts": 1794994041, "period_unit": "quarter",
    "score_format": "points", "status": "live", "widget_status": "live"}}]}

V2_SINGLE = {"live_data": {"milestone_id": "m1", "type": "esports_match", "details": {
    "away_periods": {"period_1": 14, "period_2": 17, "period_3": 13, "period_4": 16},
    "away_score": 60, "home_periods": {"period_1": 16, "period_2": 18, "period_3": 15, "period_4": 16},
    "home_score": 65, "last_updated_ts": 1794994859, "status": "complete"}}}


def st(home, away, hp, ap, status="live"):
    return ScoreState(home, away, {f"period_{i+1}": v for i, v in enumerate(hp)},
                      {f"period_{i+1}": v for i, v in enumerate(ap)}, status)


def test_parse_v1_and_v2():
    s = parse_details(extract_items(V1_SAMPLE)[0]["details"])
    assert (s.home, s.away, s.period, s.status) == (47, 44, 3, "live")
    s2 = parse_details(extract_items(V2_SINGLE)[0]["details"])
    assert (s2.home, s2.away, s2.period, s2.status) == (65, 60, 4, "complete")


def test_null_batch_is_empty():
    assert extract_items({"live_datas": None}) == []


def test_first_observation_no_events():
    assert detect_events(None, st(10, 8, [10], [8])) == []


def test_score_change():
    ev = detect_events(st(10, 8, [10], [8]), st(12, 8, [12], [8]))
    assert ev == [{"type": "score_change", "team": "home", "points": 2,
                   "home": 12, "away": 8, "period": 1}]


def test_multi_basket_jump_and_both_teams():
    ev = detect_events(st(10, 8, [10], [8]), st(15, 11, [15], [11]))
    assert [(e["team"], e["points"]) for e in ev] == [("home", 5), ("away", 3)]


def test_period_start():
    ev = detect_events(st(20, 18, [20], [18]), st(20, 18, [20, 0], [18, 0]))
    assert ev == [{"type": "period_start", "period": 2}]


def test_status_complete():
    ev = detect_events(st(65, 60, [16] * 4, [15] * 4), st(65, 60, [16] * 4, [15] * 4, "complete"))
    assert ev == [{"type": "status_change", "from": "live", "to": "complete"}]


def test_score_correction():
    ev = detect_events(st(12, 8, [12], [8]), st(10, 8, [10], [8]))
    assert ev[0]["type"] == "correction" and ev[0]["from"] == 12 and ev[0]["to"] == 10


def test_closed_period_revision_is_correction():
    ev = detect_events(st(30, 20, [20, 10], [12, 8]), st(31, 20, [21, 10], [12, 8]))
    types = sorted(e["type"] for e in ev)
    assert types == ["correction", "score_change"]
    assert [e for e in ev if e["type"] == "correction"][0]["field"] == "period_1"


def test_last_updated_ts_ignored():
    a = dict(V1_SAMPLE["live_datas"][0]["details"])
    b = {**a, "last_updated_ts": a["last_updated_ts"] + 18}
    assert content_key(a) == content_key(b)


def _feed(handler, ids=("m1",)):
    cfg = load_config()
    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    updates = []
    feed = LiveDataFeed(client, cfg, lambda: list(ids), lambda mid, rec, d: updates.append((mid, rec)))
    return feed, updates, client


def test_poll_sends_repeated_params_and_dedupes():
    seen = []
    bodies = [V1_SAMPLE, V1_SAMPLE,
              {"live_datas": [{"milestone_id": "m1", "details": {
                  **V1_SAMPLE["live_datas"][0]["details"], "home_score": 49,
                  "home_periods": {"period_1": 16, "period_2": 18, "period_3": 15}}}]}]

    def handler(req):
        seen.append(req.url.params.get_list("milestone_ids"))
        return httpx.Response(200, json=bodies[len(seen) - 1])

    async def go():
        feed, updates, client = _feed(handler, ids=("m1", "m2"))
        for _ in range(3):
            await feed.poll_once(["m1", "m2"])
        await client.aclose()
        return feed, updates

    feed, updates = asyncio.run(go())
    assert seen[0] == ["m1", "m2"]
    assert len(updates) == 2                       # unchanged second poll emits nothing
    rec = updates[1][1]
    assert rec["events"][0]["type"] == "score_change" and rec["events"][0]["points"] == 2
    assert rec["t_prev_recv"] is not None and rec["t_prev_recv"] <= rec["t_recv"]


def test_429_backs_off_interval():
    def handler(req):
        return httpx.Response(429, json={"error": {"code": "too_many_requests"}})

    async def go():
        feed, _, client = _feed(handler)
        before = feed.interval_ms
        with pytest.raises(Exception):
            await feed.poll_once(["m1"])
        await client.aclose()
        return before, feed

    before, feed = asyncio.run(go())
    assert feed.interval_ms > before and feed.stats.http_429 == 1


def test_run_survives_errors():
    calls = {"n": 0}

    def handler(req):
        calls["n"] += 1
        if calls["n"] == 1:
            raise httpx.ConnectError("boom")
        return httpx.Response(200, json=V1_SAMPLE)

    async def go():
        feed, updates, client = _feed(handler)
        feed._backoff = lambda: 0.01
        task = asyncio.create_task(feed.run())
        await asyncio.sleep(0.6)
        task.cancel()
        await client.aclose()
        return feed, updates

    feed, updates = asyncio.run(go())
    assert feed.stats.errors == 1 and len(updates) == 1
