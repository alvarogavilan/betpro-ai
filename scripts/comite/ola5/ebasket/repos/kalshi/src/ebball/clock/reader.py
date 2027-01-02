"""Game clock from the Valhalla League stream (scoreboard OCR).

The score feed has no game clock, so this reads it from the broadcast's bottom scoreboard.
It runs as its own process, separate from the logger, and writes append-only
<clock_ocr.out_dir>/clock_<channel>_<UTC date>.jsonl:

  {"kind":"clock","t_recv":<ms, frame read time>,"pos_ms":<frame position in the video stream>,
   "clock_s":<game seconds left in period>,"raw":"4:37"}
  {"kind":"status","t":...,"event":"connected"|"disconnected"|...}

Reading: crop the clock box, threshold the white digits, split into connected components,
classify each digit by nearest template (assets/clock_digits.npy). Two small dots stacked
mean ':' (M:SS) and one dot means '.' (SS.t, under a minute). A reading counts only if two adjacent
video frames read identically (debounce). Then it's written when the value changes, or every
`write_every_s` while unchanged (clock stopped).

Times: t_recv is the local time the frame was decoded. Frames arrive in ~2 s HLS bursts, so within a burst
t_recv is coarse; pos_ms (video timeline) gives exact spacing. The stream runs behind the live game,
so analysis must estimate the stream delay (e.g. align clock resets with period_start events).

One thread per channel (each concurrent game has its own stream: valhalla-league, valhalla-league-2)
writes clock_<channel>_<date>.jsonl, and a mapper thread writes channel_map_<date>.jsonl (which game is
on which stream, from the v1 live_data `url` field) once a minute.

Run:  python -m ebball.clock.reader            (runs forever, reconnects)
      python -m ebball.clock.reader --image F  (read one saved frame, for testing)
"""

from __future__ import annotations

import argparse
import json
import logging
import logging.handlers
import re
import time
from datetime import datetime, timezone
from pathlib import Path

import cv2
import numpy as np

from ebball.util import ROOT, load_config, now_ms

log = logging.getLogger("clock")


class ClockReader:
    def __init__(self, cfg: dict):
        self.cfg = cfg
        t = np.load(ROOT / cfg["templates"])
        self.templates = t.astype(np.float32)
        self.labels = json.loads((ROOT / cfg["templates"]).with_suffix(".json").read_text())["labels"]
        self.size = (16, 24)

    def crop(self, frame: np.ndarray) -> np.ndarray:
        x0, y0, x1, y1 = self.cfg["clock_box"]
        s = frame.shape[0] / self.cfg["ref_height"]
        c = frame[int(y0 * s):int(y1 * s), int(x0 * s):int(x1 * s)]
        if s != 1:
            c = cv2.resize(c, (x1 - x0, y1 - y0), interpolation=cv2.INTER_CUBIC)
        return c

    def read_crop(self, crop: np.ndarray) -> str | None:
        g = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
        _, b = cv2.threshold(g, self.cfg["threshold"], 255, cv2.THRESH_BINARY)
        n, _, st, _ = cv2.connectedComponentsWithStats(b, 8)
        comps = sorted([st[i] for i in range(1, n) if st[i][4] >= 8], key=lambda s: s[0])
        if not comps:
            return None
        h_max = max(c[3] for c in comps)
        out, dots = [], []
        for x, y, w, h, a in comps:
            if h <= 0.45 * h_max:                       # dot: part of ':' or '.'
                dots.append((x, y))
                continue
            if dots:
                out.append(":" if len(dots) >= 2 else ".")
                dots = []
            v = cv2.resize(b[y:y + h, x:x + w], self.size, interpolation=cv2.INTER_AREA).astype(np.float32) / 255
            d = np.abs(self.templates - v).mean(axis=(1, 2))
            i = int(d.argmin())
            if d[i] > self.cfg["max_glyph_dist"]:
                return None
            out.append(self.labels[i])
        if dots:
            return None
        return "".join(out)

    def read(self, frame: np.ndarray) -> str | None:
        return self.read_crop(self.crop(frame))


def to_seconds(raw: str | None) -> float | None:
    if not raw:
        return None
    m = re.fullmatch(r"(\d{1,2}):(\d{2})", raw)
    if m and int(m.group(2)) < 60:
        return int(m.group(1)) * 60 + int(m.group(2))
    m = re.fullmatch(r"(\d{1,2})\.(\d)", raw)
    if m:
        return int(m.group(1)) + int(m.group(2)) / 10
    return None


class Writer:
    def __init__(self, out_dir: Path, prefix: str):
        self.dir = out_dir
        self.prefix = prefix
        self.dir.mkdir(parents=True, exist_ok=True)

    def write(self, rec: dict) -> None:
        day = datetime.fromtimestamp((rec.get("t_recv") or rec["t"]) / 1000, tz=timezone.utc).strftime("%Y%m%d")
        with open(self.dir / f"{self.prefix}_{day}.jsonl", "a", encoding="utf-8") as f:
            f.write(json.dumps(rec, separators=(",", ":")) + "\n")


def open_stream(cfg: dict, ch: dict):
    import streamlink
    for url in ch["urls"]:
        try:
            st = streamlink.streams(url)
            s = st.get(cfg["quality"]) or st.get("best")
            if s is None:
                continue
            cap = cv2.VideoCapture(s.to_url())
            if cap.isOpened():
                return cap, url
        except Exception as e:
            log.warning("open %s failed (%s: %s)", url, type(e).__name__, str(e)[:200])
    return None, None


def run(cfg: dict, ch: dict) -> None:
    reader = ClockReader(cfg)
    w = Writer(ROOT / cfg["out_dir"], f"clock_{ch['name']}")
    hb = ROOT / cfg["heartbeat_dir"] / f"clock_{ch['name']}_heartbeat.log"
    backoff = 5
    while True:
        cap, url = open_stream(cfg, ch)
        if cap is None:
            log.warning("no stream; retry in %ss", backoff)
            time.sleep(backoff)
            backoff = min(300, backoff * 2)
            continue
        backoff = 5
        w.write({"kind": "status", "t": now_ms(), "event": "connected", "url": url, "quality": cfg["quality"]})
        log.info("connected %s", url)
        last_write = last_hb = float("-inf")   # time.monotonic(): wall-clock jumps must not pause these
        last_val = None
        stats = {"frames": 0, "samples": 0, "accepted": 0, "written": 0}
        fails = 0
        while True:
            if not cap.grab():
                fails += 1
                if fails > 50:
                    break
                time.sleep(0.05)
                continue
            fails = 0
            stats["frames"] += 1
            now = time.monotonic()   # intervals only; recorded timestamps use now_ms()
            # heartbeat = "stream alive": written even when no clock is on screen (breaks, replays)
            if now - last_hb >= 60:
                hb.parent.mkdir(parents=True, exist_ok=True)
                with open(hb, "a", encoding="utf-8") as f:
                    f.write(json.dumps({"t": now_ms(), "url": url, **stats, "last": last_val}) + "\n")
                stats = {k: 0 for k in stats}
                last_hb = now
            # HLS delivers ~2 s segments in bursts, so sample by video frames, not wall time
            if stats["frames"] % cfg["sample_every_frames"]:
                continue
            ok, a = cap.retrieve()
            t_recv = now_ms()
            pos_ms = cap.get(cv2.CAP_PROP_POS_MSEC)
            if not ok or not cap.grab():
                continue
            ok2, b = cap.retrieve()
            if not ok2:
                continue
            stats["samples"] += 1
            ra, rb = reader.read(a), reader.read(b)
            secs = to_seconds(ra)
            if ra is None or ra != rb or secs is None:
                continue
            stats["accepted"] += 1
            if ra != last_val or now - last_write >= cfg["write_every_s"]:
                w.write({"kind": "clock", "t_recv": t_recv, "pos_ms": round(pos_ms), "clock_s": secs, "raw": ra})
                stats["written"] += 1
                last_val, last_write = ra, now
        cap.release()
        w.write({"kind": "status", "t": now_ms(), "event": "disconnected"})
        log.warning("stream lost; reconnecting")


def channel_map_loop(cfg: dict) -> None:
    """Every map_interval_s: which game (milestone) is on which stream, from the public v1 live_data
    (its `url`/`streams` fields; v2 doesn't have them). Milestones = games the logger is writing now."""
    import httpx
    w = Writer(ROOT / cfg["out_dir"], "channel_map")
    raw = ROOT / cfg["raw_dir"]                 # this repo's own collector output
    while True:
        try:
            ids = {}
            for p in raw.glob("*.jsonl"):
                if time.time() - p.stat().st_mtime < 120:
                    with open(p, encoding="utf-8") as f:
                        ids[json.loads(f.readline())["milestone_id"]] = p.stem
            if ids:
                r = httpx.get(cfg["map_url"], params=[("milestone_ids", m) for m in ids], timeout=10)
                for it in (r.json().get("live_datas") or []) if r.status_code == 200 else []:
                    d = it.get("details") or {}
                    w.write({"kind": "channel_map", "t": now_ms(), "milestone_id": it.get("milestone_id"),
                             "event": ids.get(it.get("milestone_id")), "status": d.get("status"),
                             "url": d.get("url"), "streams": [s.get("url") for s in d.get("streams") or []],
                             "home": d.get("home_score"), "away": d.get("away_score")})
        except Exception as e:
            log.warning("channel map failed (%s: %s)", type(e).__name__, str(e)[:200])
        time.sleep(cfg["map_interval_s"])


def _forever(fn, *a) -> None:
    while True:
        try:
            fn(*a)
        except Exception:
            log.exception("%s crashed; restarting in 10 s", fn.__name__)
            time.sleep(10)


def main() -> int:
    import threading
    ap = argparse.ArgumentParser()
    ap.add_argument("--image", type=Path, help="read the clock from one saved frame and exit")
    args = ap.parse_args()
    cfg = load_config()["clock_ocr"]
    if args.image:
        r = ClockReader(cfg).read(cv2.imread(str(args.image)))
        print(r, to_seconds(r))
        return 0
    log_dir = ROOT / cfg["log_dir"]
    log_dir.mkdir(parents=True, exist_ok=True)
    h = logging.handlers.RotatingFileHandler(log_dir / "clock.log", maxBytes=10_000_000, backupCount=3, encoding="utf-8")
    h.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
    logging.basicConfig(level=logging.INFO, handlers=[h])
    threads = [threading.Thread(target=_forever, args=(run, cfg, ch), daemon=True, name=ch["name"])
               for ch in cfg["channels"]]
    threads.append(threading.Thread(target=_forever, args=(channel_map_loop, cfg), daemon=True, name="map"))
    for t in threads:
        t.start()
    while True:
        time.sleep(3600)


if __name__ == "__main__":
    raise SystemExit(main())
