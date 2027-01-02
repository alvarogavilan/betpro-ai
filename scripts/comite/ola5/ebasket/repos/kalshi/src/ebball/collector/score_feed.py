"""Kalshi live_data score feed: parse, detect changes, poll adaptively.

Feed scores count on first reading (no debounce). Revisions are emitted as
`correction` events. The endpoint is public; 4 Hz polling drew no HTTP 429s in a rate probe.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import random
import time
from dataclasses import dataclass, field
from typing import Awaitable, Callable, Iterable

import httpx

from ebball.util import now_ms

log = logging.getLogger(__name__)


# ---------------------------------------------------------------- parsing

@dataclass(frozen=True)
class ScoreState:
    home: int
    away: int
    home_periods: dict = field(default_factory=dict)
    away_periods: dict = field(default_factory=dict)
    status: str = ""

    @property
    def period(self) -> int:
        return max(len(self.home_periods), len(self.away_periods))


def parse_details(details: dict) -> ScoreState:
    return ScoreState(
        home=int(details.get("home_score") or 0),
        away=int(details.get("away_score") or 0),
        home_periods=dict(details.get("home_periods") or {}),
        away_periods=dict(details.get("away_periods") or {}),
        status=str(details.get("status") or ""),
    )


def extract_items(body: dict) -> list[dict]:
    """Return live_data items from a batch or single-milestone response.

    Batch returns {"live_datas": null} for bad params; treat as empty.
    """
    if "live_datas" in body:
        return list(body.get("live_datas") or [])
    if body.get("live_data"):
        return [body["live_data"]]
    return []


def content_key(details: dict) -> str:
    """Hash of details without last_updated_ts (it ticks without score changes)."""
    d = {k: v for k, v in details.items() if k != "last_updated_ts"}
    return hashlib.sha1(json.dumps(d, sort_keys=True).encode()).hexdigest()


# ---------------------------------------------------------------- detection

def _period_num(key: str) -> int:
    try:
        return int(key.rsplit("_", 1)[1])
    except (IndexError, ValueError):
        return 0


def detect_events(prev: ScoreState | None, new: ScoreState) -> list[dict]:
    """Diff two states into typed events. First observation yields nothing."""
    if prev is None:
        return []
    events: list[dict] = []

    if new.status != prev.status:
        events.append({"type": "status_change", "from": prev.status, "to": new.status})

    if new.period > prev.period:
        for p in range(prev.period + 1, new.period + 1):
            events.append({"type": "period_start", "period": p})

    for side in ("home", "away"):
        old_s, new_s = getattr(prev, side), getattr(new, side)
        delta = new_s - old_s
        if delta > 0:
            events.append({"type": "score_change", "team": side, "points": delta,
                           "home": new.home, "away": new.away, "period": new.period})
        elif delta < 0:
            events.append({"type": "correction", "team": side, "field": "score",
                           "from": old_s, "to": new_s, "home": new.home, "away": new.away})

        # Earlier (closed) periods should never change; flag if they do.
        old_p, new_p = getattr(prev, f"{side}_periods"), getattr(new, f"{side}_periods")
        current = max([_period_num(k) for k in new_p] or [0])
        for k, v in old_p.items():
            if _period_num(k) < current and k in new_p and new_p[k] != v:
                events.append({"type": "correction", "team": side, "field": k,
                               "from": v, "to": new_p[k], "home": new.home, "away": new.away})
            elif k not in new_p:
                events.append({"type": "correction", "team": side, "field": k,
                               "from": v, "to": None, "home": new.home, "away": new.away})
    return events


# ---------------------------------------------------------------- polling

UpdateCallback = Callable[[str, dict, dict], Awaitable[None] | None]


@dataclass
class FeedStats:
    polls: int = 0
    ok: int = 0
    http_429: int = 0
    errors: int = 0
    changes: int = 0

    def snapshot_and_reset(self) -> dict:
        d = dict(self.__dict__)
        self.polls = self.ok = self.http_429 = self.errors = self.changes = 0
        return d


class LiveDataFeed:
    """Polls live_data/batch for a changing set of milestones.

    on_update(milestone_id, record, details) is called only when a milestone's
    content changes. `record` carries timing (t_send, t_recv, t_prev_recv =
    last poll that still showed the old state) and detected events.
    """

    def __init__(self, client: httpx.AsyncClient, cfg: dict,
                 milestones: Callable[[], Iterable[str]], on_update: UpdateCallback):
        sf = cfg["score_feed"]
        base = cfg["kalshi"][f"base_url_{sf['endpoint']}"]
        self.url = f"{base}/live_data/batch"
        self.client = client
        self.milestones = milestones
        self.on_update = on_update
        self.min_ms = sf["poll_interval_ms"]
        self.max_ms = sf["max_interval_ms"]
        self.factor = sf["backoff_factor_on_429"]
        self.recover_after_s = sf["recover_after_s"]
        self.recover_step_ms = sf["recover_step_ms"]
        self.batch_size = sf["batch_size"]
        self.interval_ms = float(self.min_ms)
        self.last_429_mono = 0.0
        self.last_recover_mono = time.monotonic()
        self.err_streak = 0
        self.stats = FeedStats()
        self._state: dict[str, ScoreState] = {}
        self._key: dict[str, str] = {}
        self._last_recv: dict[str, int] = {}

    def forget(self, milestone_id: str) -> None:
        self._state.pop(milestone_id, None)
        self._key.pop(milestone_id, None)
        self._last_recv.pop(milestone_id, None)

    def state(self, milestone_id: str) -> ScoreState | None:
        return self._state.get(milestone_id)

    def _on_429(self) -> None:
        self.stats.http_429 += 1
        self.interval_ms = min(self.max_ms, self.interval_ms * self.factor)
        self.last_429_mono = time.monotonic()
        log.warning("live_data 429; poll interval -> %.0f ms", self.interval_ms)

    def _maybe_recover(self) -> None:
        now = time.monotonic()
        if (self.interval_ms > self.min_ms
                and now - self.last_429_mono > self.recover_after_s
                and now - self.last_recover_mono > self.recover_after_s / 10):
            self.interval_ms = max(self.min_ms, self.interval_ms - self.recover_step_ms)
            self.last_recover_mono = now
            log.info("live_data clean stretch; poll interval -> %.0f ms", self.interval_ms)

    async def poll_once(self, ids: list[str]) -> None:
        for i in range(0, len(ids), self.batch_size):
            chunk = ids[i:i + self.batch_size]
            self.stats.polls += 1
            t_send = now_ms()
            # Repeated params; comma-joined returns {"live_datas": null}.
            r = await self.client.get(self.url, params=[("milestone_ids", m) for m in chunk])
            t_recv = now_ms()
            if r.status_code == 429:
                self._on_429()
                raise RateLimited()
            r.raise_for_status()
            self.stats.ok += 1
            for item in extract_items(r.json()):
                await self._handle_item(item, t_send, t_recv)

    async def _handle_item(self, item: dict, t_send: int, t_recv: int) -> None:
        mid = item.get("milestone_id")
        details = item.get("details") or {}
        if not mid:
            return
        key = content_key(details)
        prev_recv = self._last_recv.get(mid)
        self._last_recv[mid] = t_recv
        if self._key.get(mid) == key:
            return
        new = parse_details(details)
        events = detect_events(self._state.get(mid), new)
        self._key[mid] = key
        self._state[mid] = new
        self.stats.changes += 1
        record = {"t_send": t_send, "t_recv": t_recv, "t_prev_recv": prev_recv,
                  "events": events}
        res = self.on_update(mid, record, details)
        if asyncio.iscoroutine(res):
            await res

    async def run(self) -> None:
        """Poll forever. Never raises except CancelledError."""
        next_t = time.monotonic()
        while True:
            delay = next_t - time.monotonic()
            if delay > 0:
                await asyncio.sleep(delay)
            next_t = max(next_t + self.interval_ms / 1000, time.monotonic())
            ids = sorted(set(self.milestones()))
            if not ids:
                continue
            try:
                await self.poll_once(ids)
                self.err_streak = 0
                self._maybe_recover()
            except asyncio.CancelledError:
                raise
            except RateLimited:
                self.err_streak += 1
                await asyncio.sleep(self._backoff())
            except Exception as e:  # network, JSON, 5xx, callback bugs
                self.stats.errors += 1
                self.err_streak += 1
                wait = self._backoff()
                log.warning("live_data poll failed (%s: %s); retry in %.1fs",
                            type(e).__name__, e, wait)
                await asyncio.sleep(wait)

    def _backoff(self) -> float:
        n = max(1, self.err_streak)
        return min(30.0, 0.5 * 2 ** (n - 1)) * (0.5 + random.random() / 2)


class RateLimited(Exception):
    pass
