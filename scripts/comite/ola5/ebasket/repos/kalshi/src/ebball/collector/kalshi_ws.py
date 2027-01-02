"""Kalshi websocket: orderbook_delta + trade for a changing set of markets.

Auth is required for the connection. Reconnects forever with backoff and
re-subscribes the current market set. Each raw message is passed to
on_message(msg_dict, t_recv_ms). Seq gaps trigger a get_snapshot.
"""

from __future__ import annotations

import asyncio
import json
import logging
import random
from typing import Callable

from websockets.asyncio.client import connect

from ebball.collector.kalshi_client import Signer
from ebball.util import now_ms

log = logging.getLogger(__name__)

CHANNELS = ("orderbook_delta", "trade")
TYPE_CHANNEL = {"orderbook_snapshot": "orderbook_delta", "orderbook_delta": "orderbook_delta",
                "trade": "trade"}


class KalshiWS:
    def __init__(self, url: str, path: str, signer: Signer,
                 on_message: Callable[[dict, int], None],
                 on_status: Callable[[str, dict], None] | None = None):
        self.url = url
        self.path = path
        self.signer = signer
        self.on_message = on_message
        self.on_status = on_status or (lambda kind, info: None)
        self.desired: set[str] = set()
        self.connected = False
        self.msgs = 0
        self.reconnects = 0
        self.seq_gaps = 0
        self._ws = None
        self._subscribed: set[str] = set()
        self._pending: dict[int, tuple[str, set[str]]] = {}
        self._sid: dict[str, int] = {}          # channel -> sid
        self._seq: dict[int, int] = {}          # sid -> last seq
        self._next_id = 1
        self._wake = asyncio.Event()

    def set_markets(self, tickers: set[str]) -> None:
        if tickers != self.desired:
            self.desired = set(tickers)
            self._wake.set()

    async def run(self) -> None:
        streak = 0
        while True:
            try:
                headers = self.signer.headers("GET", self.path)
                async with connect(self.url, additional_headers=headers, max_size=None,
                                   ping_interval=20, ping_timeout=20, open_timeout=15) as ws:
                    self._reset(ws)
                    self.connected = True
                    streak = 0
                    log.info("ws connected")
                    self.on_status("ws_connected", {})
                    await self._session(ws)
            except asyncio.CancelledError:
                raise
            except Exception as e:
                streak += 1
                wait = min(60.0, 2 ** min(streak, 6)) * (0.5 + random.random() / 2)
                log.warning("ws disconnected (%s: %s); reconnect in %.1fs", type(e).__name__, e, wait)
                self.on_status("ws_disconnected", {"error": f"{type(e).__name__}: {e}"})
                self.connected = False
                self.reconnects += 1
                await asyncio.sleep(wait)
            else:
                self.connected = False
                self.reconnects += 1
                self.on_status("ws_disconnected", {"error": "closed"})
                await asyncio.sleep(1 + random.random())

    def _reset(self, ws) -> None:
        self._ws = ws
        self._subscribed.clear()
        self._pending.clear()
        self._sid.clear()
        self._seq.clear()

    async def _session(self, ws) -> None:
        reconciler = asyncio.create_task(self._reconcile_loop())
        try:
            async for raw in ws:
                t_recv = now_ms()
                self.msgs += 1
                try:
                    msg = json.loads(raw)
                except ValueError:
                    log.warning("ws non-JSON frame dropped")
                    continue
                await self._handle(msg, t_recv)
        finally:
            reconciler.cancel()

    async def _send(self, cmd: str, params: dict, tag: tuple[str, set[str]] | None = None) -> int:
        mid = self._next_id
        self._next_id += 1
        if tag:
            self._pending[mid] = tag
        await self._ws.send(json.dumps({"id": mid, "cmd": cmd, "params": params}))
        return mid

    async def _reconcile_loop(self) -> None:
        while True:
            try:
                await self._reconcile()
            except asyncio.CancelledError:
                raise
            except Exception as e:
                log.warning("ws reconcile failed (%s: %s)", type(e).__name__, e)
            self._wake.clear()
            try:
                await asyncio.wait_for(self._wake.wait(), timeout=5)
            except asyncio.TimeoutError:
                pass

    async def _reconcile(self) -> None:
        add = self.desired - self._subscribed
        remove = self._subscribed - self.desired
        if add:
            # Re-sending subscribe on a channel adds markets to its existing sid.
            await self._send("subscribe", {"channels": list(CHANNELS), "market_tickers": sorted(add)},
                             tag=("add", add))
            self._subscribed |= add
        if remove:
            for ch in CHANNELS:
                sid = self._sid.get(ch)
                if sid is not None:
                    await self._send("update_subscription", {"sids": [sid], "market_tickers": sorted(remove),
                                                             "action": "delete_markets"})
            self._subscribed -= remove

    async def _handle(self, msg: dict, t_recv: int) -> None:
        typ = msg.get("type")
        sid = msg.get("sid")
        if typ in TYPE_CHANNEL and sid is not None:
            self._sid.setdefault(TYPE_CHANNEL[typ], sid)
            seq = msg.get("seq")
            if seq is not None:
                last = self._seq.get(sid)
                if last is not None and seq != last + 1 and typ != "orderbook_snapshot":
                    self.seq_gaps += 1
                    log.warning("ws seq gap sid=%s %s -> %s; requesting snapshot", sid, last, seq)
                    self.on_status("seq_gap", {"sid": sid, "from": last, "to": seq})
                    if TYPE_CHANNEL[typ] == "orderbook_delta" and self._subscribed:
                        await self._send("update_subscription", {"sids": [sid], "action": "get_snapshot",
                                                                 "market_tickers": sorted(self._subscribed)})
                self._seq[sid] = seq
        elif typ == "subscribed":
            m = msg.get("msg") or {}
            if m.get("channel") and m.get("sid") is not None:
                self._sid[m["channel"]] = m["sid"]
        elif typ == "error":
            err = msg.get("msg") or {}
            tag = self._pending.pop(msg.get("id"), None)
            log.warning("ws error code=%s msg=%s (cmd id=%s)", err.get("code"), err.get("msg"), msg.get("id"))
            if tag and tag[0] == "add":
                self._subscribed -= tag[1]   # retried on next reconcile
            self.on_status("ws_error", {"code": err.get("code"), "msg": err.get("msg")})
            return
        elif typ in ("ok", "unsubscribed"):
            self._pending.pop(msg.get("id"), None)
        self.on_message(msg, t_recv)
