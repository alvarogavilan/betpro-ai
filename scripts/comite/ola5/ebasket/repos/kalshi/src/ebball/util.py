"""Shared helpers: the one clock used for timestamps, HTTP Date skew, .env, config access."""

from __future__ import annotations

import logging
import os
import time
from email.utils import parsedate_to_datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]          # repository root
log = logging.getLogger(__name__)


def now_ms() -> int:
    """UTC epoch milliseconds. The only clock used for recorded timestamps."""
    return time.time_ns() // 1_000_000


def date_header_skew_ms(date_header: str | None, t_recv_ms: int) -> int | None:
    """Machine clock minus server clock (ms), from an HTTP `Date` header received at t_recv_ms.

    The header has whole-second resolution (truncated), so the server time is taken as the middle of
    that second: +-0.5 s plus network latency. Good enough to catch a wrong machine clock, not to
    correct latency measurements. None if the header is missing or unparseable."""
    if not date_header:
        return None
    try:
        server_ms = int(parsedate_to_datetime(date_header).timestamp() * 1000) + 500
    except (TypeError, ValueError, IndexError):
        return None
    return t_recv_ms - server_ms


def load_config(path: Path | None = None, require_signal: bool = False) -> dict:
    """Settings merged with the signal parameters; see ebball.config."""
    from ebball.config import load_config as _load
    return _load(path, require_signal=require_signal)


def load_env() -> dict[str, str]:
    """Read KEY=VALUE pairs from this repo's .env (gitignored) without printing values.

    Real environment variables take precedence over the file. Only the collector needs it (Kalshi API key)."""
    env: dict[str, str] = {}
    p = ROOT / ".env"
    if p.exists():
        for line in p.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    for k in list(env):
        if k in os.environ:
            env[k] = os.environ[k]
    for k in ("KALSHI_KEY_ID", "KALSHI_API_KEY_ID", "KALSHI_PRIVATE_KEY", "KALSHI_PRIVATE_KEY_PATH"):
        if k in os.environ and k not in env:
            env[k] = os.environ[k]
    return env
