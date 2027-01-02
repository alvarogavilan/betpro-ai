"""Kalshi's official settlement results for the series, from the public API (no key needed).

Paged, at most one request per second and a hard cap on requests (a collector on the same machine shares the
per-IP rate budget). Writes audit.settlements (under work_dir).

Usage: python -m analysis.fetch_settlements [--since 2026-11-17]
"""

from __future__ import annotations

import argparse
import json
import time
from datetime import datetime, timezone

import httpx

from ebball.config import assert_writable
from ebball.util import load_config

MAX_REQ = 12


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--since", default="2026-11-17", help="markets closing on or after this date (UTC)")
    args = ap.parse_args()
    cfg = load_config()
    out = assert_writable(cfg["audit"]["settlements"], cfg)
    base = cfg["kalshi"]["base_url_v2"]
    min_close = int(datetime.fromisoformat(args.since).replace(tzinfo=timezone.utc).timestamp())
    params = {"series_ticker": cfg["kalshi"]["series_ticker"], "status": "settled", "limit": 1000, "min_close_ts": min_close}
    n_req, rows = 0, []
    with httpx.Client(timeout=30) as cli:
        while n_req < MAX_REQ:
            r = cli.get(f"{base}/markets", params=params)
            n_req += 1
            r.raise_for_status()
            d = r.json()
            rows += d.get("markets") or []
            cur = d.get("cursor")
            if not cur or not d.get("markets"):
                break
            params["cursor"] = cur
            time.sleep(1.1)
    out.parent.mkdir(parents=True, exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        for m in rows:
            f.write(json.dumps(m) + "\n")
    print(f"{len(rows)} markets, {n_req} requests -> {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
