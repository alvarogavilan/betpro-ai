import json

from ebball.collector.kalshi_ws import KalshiWS
from ebball.collector.logger import GameWriter


def test_writer_appends_never_truncates(tmp_path):
    p = tmp_path / "g.jsonl"
    w = GameWriter(p)
    w.write("a", x=1)
    w.close()
    GameWriter(p).write("b", x=2)
    kinds = [json.loads(l)["kind"] for l in p.read_text().splitlines()]
    assert kinds == ["a", "b"]


class FakeSock:
    def __init__(self):
        self.sent = []

    async def send(self, s):
        self.sent.append(json.loads(s))


def _ws():
    got = []
    ws = KalshiWS("wss://x", "/p", signer=None, on_message=lambda m, t: got.append(m))
    ws._reset(FakeSock())
    return ws, got


def test_ws_reconcile_add_and_remove():
    import asyncio
    ws, _ = _ws()

    async def go():
        ws.set_markets({"A", "B"})
        await ws._reconcile()
        await ws._handle({"type": "orderbook_snapshot", "sid": 7, "seq": 1, "msg": {"market_ticker": "A"}}, 0)
        await ws._handle({"type": "trade", "sid": 8, "seq": 1, "msg": {"market_ticker": "A"}}, 0)
        ws.set_markets({"A"})
        await ws._reconcile()

    asyncio.run(go())
    sent = ws._ws.sent
    assert sent[0]["cmd"] == "subscribe" and sorted(sent[0]["params"]["market_tickers"]) == ["A", "B"]
    removes = [s for s in sent if s["cmd"] == "update_subscription"]
    assert {r["params"]["sids"][0] for r in removes} == {7, 8}
    assert all(r["params"]["action"] == "delete_markets" for r in removes)


def test_ws_seq_gap_requests_snapshot():
    import asyncio
    ws, got = _ws()

    async def go():
        ws.set_markets({"A"})
        await ws._reconcile()
        await ws._handle({"type": "orderbook_snapshot", "sid": 1, "seq": 1, "msg": {"market_ticker": "A"}}, 0)
        await ws._handle({"type": "orderbook_delta", "sid": 1, "seq": 3, "msg": {"market_ticker": "A"}}, 0)

    asyncio.run(go())
    assert ws.seq_gaps == 1
    assert ws._ws.sent[-1]["params"]["action"] == "get_snapshot"
    assert len(got) == 2


def test_ws_subscribe_error_retries():
    import asyncio
    ws, _ = _ws()

    async def go():
        ws.set_markets({"A"})
        await ws._reconcile()
        await ws._handle({"id": 1, "type": "error", "msg": {"code": 27, "msg": "too fast"}}, 0)
        assert "A" not in ws._subscribed
        await ws._reconcile()

    asyncio.run(go())
    assert [s["cmd"] for s in ws._ws.sent] == ["subscribe", "subscribe"]


def test_date_header_skew():
    from ebball.util import date_header_skew_ms
    server = 1_795_908_110_000                           # Sat, 28 Nov 2026 23:21:50 GMT
    hdr = "Sat, 28 Nov 2026 23:21:50 GMT"
    assert date_header_skew_ms(hdr, server + 500) == 0
    assert date_header_skew_ms(hdr, server + 500 + 10_800_000) == 10_800_000   # machine 3 h fast
    assert date_header_skew_ms(None, server) is None
    assert date_header_skew_ms("garbage", server) is None


def test_rest_tracks_skew_from_date_header():
    import asyncio
    import httpx
    from ebball.collector.kalshi_client import KalshiREST, RateLimiter

    def handler(request):
        return httpx.Response(200, json={}, headers={"Date": "Sat, 28 Nov 2026 23:21:50 GMT"})

    async def go():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as c:
            rest = KalshiREST(c, "https://x", RateLimiter(100))
            assert rest.skew_ms is None
            await rest.get("/a")
            return rest.skew_ms

    skew = asyncio.run(go())
    assert skew is not None and abs(skew) > 0          # real clock vs a fixed past date: just measured


def test_lifecycle_uses_kalshi_clock_when_machine_clock_is_off(monkeypatch):
    from types import SimpleNamespace
    from ebball.collector import logger as run
    t0 = 1_795_908_000_000                               # scheduled start
    monkeypatch.setattr(run, "now_ms", lambda: t0 + 3 * 3_600_000 + 4_000)   # machine clock 3 h fast
    calls = []
    g = SimpleNamespace(state="pregame", start_ms=t0, final_at_mono=None, event_ticker="X")
    fake = SimpleNamespace(lc={"stale_after_hours": 3, "postgame_grace_s": 180, "max_clock_skew_s": 5},
                           rest=SimpleNamespace(skew_ms=None), games={"X": g},
                           _set_state=lambda g, new, reason="": calls.append((new, reason)))
    fake._sched_now = lambda: run.Logger._sched_now(fake)
    run.Logger._lifecycle(fake)
    assert calls == [("done", "never went live")]        # what happened to games on 2026-11-22..28
    calls.clear()
    fake.rest.skew_ms = 3 * 3_600_000                    # skew measured from Date headers
    run.Logger._lifecycle(fake)
    assert calls == []
