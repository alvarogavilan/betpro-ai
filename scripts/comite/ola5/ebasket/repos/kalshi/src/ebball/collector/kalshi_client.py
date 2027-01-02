"""Kalshi auth (request signing) and a small async REST client for public reads.

The private key is read from .env (inline, or by path) and never printed or logged.
"""

from __future__ import annotations

import asyncio
import base64
import logging
import statistics
import time
from collections import deque
from pathlib import Path

import httpx
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ed25519, padding, rsa

from ebball.util import date_header_skew_ms, now_ms

log = logging.getLogger(__name__)


def load_private_key(raw: str | bytes):
    """Parse a private key given as PEM text (literal "\\n" escapes allowed) or
    as bare base64 DER (PKCS8 / traditional RSA). Never logs the key."""
    if isinstance(raw, bytes):
        raw = raw.decode("ascii", errors="strict")
    text = raw.strip().strip('"').strip("'").replace("\\n", "\n")
    if text.startswith("-----BEGIN"):
        return serialization.load_pem_private_key(text.encode(), password=None)
    der = base64.b64decode("".join(text.split()), validate=True)
    return serialization.load_der_private_key(der, password=None)


class Signer:
    """Builds KALSHI-ACCESS-* headers. Supports RSA (PSS/SHA256) and Ed25519 keys."""

    def __init__(self, key_id: str, key):
        self.key_id = key_id
        self._key = key
        if not isinstance(self._key, (rsa.RSAPrivateKey, ed25519.Ed25519PrivateKey)):
            raise ValueError("unsupported private key type (need RSA or Ed25519)")

    @classmethod
    def from_env(cls, env: dict[str, str]) -> "Signer | None":
        """Key ID: KALSHI_KEY_ID (or KALSHI_API_KEY_ID).
        Key: KALSHI_PRIVATE_KEY (inline PEM or base64), else KALSHI_PRIVATE_KEY_PATH,
        which may also hold the key inline if it isn't an existing file."""
        key_id = env.get("KALSHI_KEY_ID") or env.get("KALSHI_API_KEY_ID") or ""
        inline = env.get("KALSHI_PRIVATE_KEY", "")
        path_val = env.get("KALSHI_PRIVATE_KEY_PATH", "")
        if not key_id:
            log.warning("KALSHI_KEY_ID not set; no authenticated access")
            return None
        if not inline and path_val:
            try:
                is_file = Path(path_val).is_file()
            except OSError:
                is_file = False
            if is_file:
                inline = Path(path_val).read_text()
            else:
                inline = path_val  # key pasted into the PATH variable
        if not inline:
            log.warning("KALSHI_PRIVATE_KEY not set; no authenticated access")
            return None
        try:
            return cls(key_id, load_private_key(inline))
        except Exception as e:
            log.warning("could not load private key (%s); no authenticated access", type(e).__name__)
            return None

    def headers(self, method: str, path: str) -> dict[str, str]:
        ts = str(now_ms())
        msg = (ts + method.upper() + path.split("?", 1)[0]).encode()
        if isinstance(self._key, rsa.RSAPrivateKey):
            sig = self._key.sign(
                msg,
                padding.PSS(mgf=padding.MGF1(hashes.SHA256()), salt_length=padding.PSS.DIGEST_LENGTH),
                hashes.SHA256(),
            )
        else:
            sig = self._key.sign(msg)
        return {
            "KALSHI-ACCESS-KEY": self.key_id,
            "KALSHI-ACCESS-SIGNATURE": base64.b64encode(sig).decode(),
            "KALSHI-ACCESS-TIMESTAMP": ts,
        }


class RateLimiter:
    """Async token bucket with AIMD: halves the rate on 429, recovers +1 rps
    per clean `recover_s`, never above max_rps."""

    def __init__(self, rps: float, min_rps: float = 1.0, recover_s: float = 60.0,
                 penalty_pause_s: float = 2.0):
        self.max_rps = rps
        self.min_rps = min_rps
        self.rps = rps
        self.recover_s = recover_s
        self.penalty_pause_s = penalty_pause_s
        self.tokens = rps
        self.updated = time.monotonic()
        self.paused_until = 0.0
        self.last_penalty = 0.0
        self.last_recover = 0.0
        self._lock = asyncio.Lock()

    def penalize(self) -> None:
        now = time.monotonic()
        self.rps = max(self.min_rps, self.rps / 2)
        self.tokens = 0
        self.paused_until = now + self.penalty_pause_s
        self.last_penalty = now
        log.warning("REST 429; limiter -> %.1f rps", self.rps)

    def _maybe_recover(self, now: float) -> None:
        if (self.rps < self.max_rps and now - self.last_penalty > self.recover_s
                and now - self.last_recover > self.recover_s):
            self.rps = min(self.max_rps, self.rps + 1)
            self.last_recover = now
            log.info("REST limiter recovered -> %.1f rps", self.rps)

    async def acquire(self) -> None:
        async with self._lock:
            while True:
                now = time.monotonic()
                if now < self.paused_until:
                    await asyncio.sleep(self.paused_until - now)
                    continue
                self._maybe_recover(now)
                self.tokens = min(self.rps, self.tokens + (now - self.updated) * self.rps)
                self.updated = now
                if self.tokens >= 1:
                    self.tokens -= 1
                    return
                await asyncio.sleep((1 - self.tokens) / self.rps)


class KalshiREST:
    """Public market-data reads (events, milestones, orderbook, trades)."""

    def __init__(self, client: httpx.AsyncClient, base_url: str, limiter: RateLimiter):
        self.client = client
        self.base = base_url.rstrip("/")
        self.limiter = limiter
        self.requests = 0
        self.errors = 0
        self.http_429 = 0
        self._skews: deque[int] = deque(maxlen=15)

    @property
    def skew_ms(self) -> int | None:
        """Machine clock minus Kalshi server clock (median of recent responses' Date headers), or None."""
        return int(statistics.median(self._skews)) if self._skews else None

    async def get(self, path: str, params=None) -> dict:
        await self.limiter.acquire()
        self.requests += 1
        try:
            r = await self.client.get(self.base + path, params=params)
        except httpx.HTTPError:
            self.errors += 1
            raise
        skew = date_header_skew_ms(r.headers.get("date"), now_ms())
        if skew is not None:
            self._skews.append(skew)
        if r.status_code == 429:
            self.http_429 += 1
            self.limiter.penalize()
        if r.status_code >= 400:
            self.errors += 1
        r.raise_for_status()
        return r.json()

    async def paginate(self, path: str, params: dict, key: str, max_pages: int = 20) -> list[dict]:
        out: list[dict] = []
        params = dict(params)
        for _ in range(max_pages):
            body = await self.get(path, params)
            out.extend(body.get(key) or [])
            cursor = body.get("cursor")
            if not cursor:
                break
            params["cursor"] = cursor
        return out

    async def open_events(self, series_ticker: str) -> list[dict]:
        return await self.paginate("/events", {"series_ticker": series_ticker, "status": "open",
                                               "with_nested_markets": "true", "limit": 200}, "events")

    async def milestones_since(self, competition: str, min_start_iso: str) -> list[dict]:
        return await self.paginate("/milestones", {"competition": competition,
                                                   "minimum_start_date": min_start_iso,
                                                   "limit": 200}, "milestones")

    async def milestones_for_event(self, event_ticker: str) -> list[dict]:
        body = await self.get("/milestones", {"related_event_ticker": event_ticker, "limit": 5})
        return body.get("milestones") or []

    async def event(self, event_ticker: str) -> dict:
        return await self.get(f"/events/{event_ticker}", {"with_nested_markets": "true"})

    async def orderbook(self, ticker: str) -> dict:
        return await self.get(f"/markets/{ticker}/orderbook")

    async def trades(self, ticker: str, min_ts_s: int) -> list[dict]:
        """Trades since min_ts_s (Unix seconds)."""
        params = {"ticker": ticker, "limit": 1000, "min_ts": min_ts_s}
        return await self.paginate("/markets/trades", params, "trades", max_pages=3)
