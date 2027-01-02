"""Join the stream-OCR game clock to logged games.

For each game (scheduled since clock_ocr.join.since, outside the excluded windows):
  1. channel: which stream showed it (channel_map records, majority vote).
  2. readings on that channel in the game's window, cleaned of OCR glitches, split at clock resets,
     each segment given its feed period (ebball.clock.game_time).
  3. stream delay per connection from period-start anchors over all games (pass 1), then the game's
     clock: hindsight (for fitting) and as-of (for backtests / live) game seconds left (pass 2).

Reads game files from analysis.raw_dir and clock files from clock_ocr.join.clock_dir (both read-only);
caches game metadata in clock_ocr.join.meta_cache (under work_dir).
"""

from __future__ import annotations

import bisect
import json
import time
from array import array
from collections import Counter, defaultdict
from pathlib import Path

from ebball.clock.game_time import Delays, GameClock, Reading, anchors, clean, periods_of, split_periods
from ebball.data.games import Game, iso_to_ms
from ebball.util import ROOT


SAMPLE_MS = 10_000


def load_meta(path: Path, cache_dir: Path | None = None) -> Game:
    """Game with session info, states, scores, period starts and end; no order book (fast).
    Finished games (closed, file untouched for 30 min) are cached as JSON."""
    st = path.stat()
    cp = cache_dir / (path.stem + ".json") if cache_dir else None
    if cp and cp.exists():
        c = json.loads(cp.read_text(encoding="utf-8"))
        if c.get("size") == st.st_size:
            g = Game(path=path, event=c["event"], start_date=c["start_date"], scores=c["scores"],
                     states=[tuple(s) for s in c["states"]], t_end=c["t_end"])
            g.period_starts = {int(k): v for k, v in c["period_starts"].items()}
            return g
    g = Game(path=path)
    with open(path, encoding="utf-8") as f:
        for line in f:
            if line.startswith('{"kind":"ws"') or line.startswith('{"kind":"rest_orderbook"'):
                continue
            try:
                r = json.loads(line)
            except json.JSONDecodeError:
                continue
            k = r.get("kind")
            if k == "session_start":
                g.event = r.get("event_ticker", g.event)
                g.start_date = r.get("start_date") or g.start_date
            elif k == "state":
                g.states.append((r["t"], r["to"]))
            elif k == "score_event":
                typ = r.get("type")
                if typ == "score_change":
                    g.scores.append({"t_recv": r["t_recv"], "home": r["home"], "away": r["away"]})
                elif typ == "period_start":
                    g.period_starts.setdefault(r["period"], r["t_recv"])
                elif typ == "status_change" and r.get("to") in ("closed", "complete") and g.t_end is None:
                    g.t_end = r["t_recv"]
    if cp and g.t_end is not None and time.time() - st.st_mtime > 1800:
        cp.parent.mkdir(parents=True, exist_ok=True)
        cp.write_text(json.dumps({"size": st.st_size, "event": g.event, "start_date": g.start_date,
                                  "scores": g.scores, "states": g.states, "t_end": g.t_end,
                                  "period_starts": g.period_starts}), encoding="utf-8")
    return g


class Channel:
    """All readings of one channel, in receive order (parallel arrays; Reading objects built per game)."""

    def __init__(self):
        self.t, self.pos, self.clock, self.conn = array("q"), array("q"), array("d"), array("i")
        self.conns: list[str] = []

    def add(self, t: int, pos: int, clock: float) -> None:
        # The machine clock was once set back 3 h (2026-11-28): readings written before the
        # correction carry times that overlap later ones. Drop them, keeping one time order.
        if self.t and self.t[-1] > t + 60_000:
            while self.t and self.t[-1] >= t:
                for a in (self.t, self.pos, self.clock, self.conn):
                    a.pop()
        self.t.append(t)
        self.pos.append(pos)
        self.clock.append(clock)
        self.conn.append(len(self.conns) - 1)

    def between(self, lo: int, hi: int) -> list[Reading]:
        i, j = bisect.bisect_left(self.t, lo), bisect.bisect_right(self.t, hi)
        return [Reading(self.t[k], self.pos[k], self.clock[k], self.conns[self.conn[k]]) for k in range(i, j)]


def load_clock(cfg: dict) -> tuple[dict[str, Channel], dict[str, str]]:
    """({channel: Channel}, {conn id: site}). A conn id is '<channel>:<n>', one per stream (re)connect."""
    d = ROOT / cfg["join"]["clock_dir"]            # read-only source
    names = {ch["name"] for ch in cfg["channels"]}
    chans: dict[str, Channel] = {}
    site_of: dict[str, str] = {}
    for p in sorted(d.glob("clock_*.jsonl")):
        parts = p.stem.split("_")
        if len(parts) != 3 or parts[1] not in names:
            continue
        name = parts[1]
        ch = chans.setdefault(name, Channel())
        if not ch.conns:
            ch.conns.append(f"{name}:0")
            site_of[f"{name}:0"] = "?"
        with open(p, encoding="utf-8") as f:
            for line in f:
                if line.startswith('{"kind":"clock"'):
                    try:
                        r = json.loads(line)
                    except json.JSONDecodeError:
                        continue
                    ch.add(r["t_recv"], r.get("pos_ms", 0), r["clock_s"])
                elif '"event":"connected"' in line:
                    r = json.loads(line)
                    cid = f"{name}:{len(ch.conns)}"
                    ch.conns.append(cid)
                    site_of[cid] = (r.get("url") or "").split("/")[2] if r.get("url") else "?"
    return chans, site_of


def _stream_key(url: str) -> str:
    return url.rstrip("/").split("/")[-1].replace("_", "-")


def load_channel_map(cfg: dict) -> dict[str, list[tuple[int, str]]]:
    """{event ticker: [(t, channel)]} from channel_map records."""
    keys = {_stream_key(u): ch["name"] for ch in cfg["channels"] for u in ch["urls"]}
    out: dict[str, list] = defaultdict(list)
    for p in sorted((ROOT / cfg["join"]["clock_dir"]).glob("channel_map_*.jsonl")):
        for line in open(p, encoding="utf-8"):
            try:
                r = json.loads(line)
            except json.JSONDecodeError:
                continue
            if r.get("event") and r.get("url") and _stream_key(r["url"]) in keys:
                out[r["event"]].append((r["t"], keys[_stream_key(r["url"])]))
    return out


def game_channel(g: Game, cmap: dict) -> str | None:
    v = [ch for t, ch in cmap.get(g.event, []) if g.t_end is None or t <= g.t_end]
    return Counter(v).most_common(1)[0][0] if v else None


def game_window(g: Game) -> tuple[int, int]:
    """Receive-time window for a game's readings: from 60 s before Q1 to 30 s after `closed`."""
    t1 = g.period_starts[1]
    end = g.t_end if g.t_end is not None else max(g.period_starts.values()) + 15 * 60_000
    return t1 - 60_000, end + 30_000


def game_readings(g: Game, ch: Channel, j: dict) -> tuple[list[Reading], int]:
    lo, hi = game_window(g)
    return clean(ch.between(lo, hi), max_clock_s=j.get("max_clock_s", 300), tol_s=j["glitch_tol_s"])


def select_games(cfg_all: dict, since: str, until: str | None) -> list[Game]:
    j = cfg_all["clock_ocr"]["join"]
    lo, hi = iso_to_ms(since), iso_to_ms(until) if until else None
    excl = [(iso_to_ms(a), iso_to_ms(b)) for a, b in j.get("exclude", [])]
    cache = ROOT / j["meta_cache"]
    out = []
    for p in sorted((ROOT / cfg_all["analysis"]["raw_dir"]).glob("*.jsonl")):
        if p.stat().st_mtime * 1000 < lo:
            continue
        g = load_meta(p, cache)
        if not g.start_date or 1 not in g.period_starts or g.event in j.get("exclude_events", []):
            continue
        s = iso_to_ms(g.start_date)
        if s < lo or (hi is not None and s >= hi) or any(a <= s < b for a, b in excl):
            continue
        out.append(g)
    return out


def build_clocks(cfg_all: dict, games: list[Game], kind: str | None = None):
    """Returns ({event: GameClock}, {event: channel or None}, {event: glitches dropped}, anchors by kind,
    Delays used). Pass 1 collects delay anchors from every game; pass 2 builds each game's clock."""
    c = cfg_all["clock_ocr"]
    j = c["join"]
    qs, ots = c["quarter_game_s"], c["ot_game_s"]
    chans, site_of = load_clock(c)
    cmap = load_channel_map(c)
    chan_of = {g.event: game_channel(g, cmap) for g in games}
    anc = {"appear": [], "run": []}
    for g in games:
        ch = chans.get(chan_of[g.event] or "")
        if ch is None:
            continue
        rd, _ = game_readings(g, ch, j)
        segs = split_periods(rd)
        periods = periods_of(segs, g.period_starts, qs, ots)
        for k in anc:
            anc[k] += anchors(segs, periods, g.period_starts, qs, ots, kind=k)
    delays = Delays(anc[kind or j["delay_anchor"]], site_of, default_s=j["default_delay_s"])
    clocks, glitches = {}, {}
    for g in games:
        ch = chans.get(chan_of[g.event] or "")
        if ch is None:
            continue
        rd, glitches[g.event] = game_readings(g, ch, j)
        clocks[g.event] = GameClock(rd, g.period_starts, delays, qs, ots, max_age_s=j["max_age_s"])
    return clocks, chan_of, glitches, anc, delays, site_of
