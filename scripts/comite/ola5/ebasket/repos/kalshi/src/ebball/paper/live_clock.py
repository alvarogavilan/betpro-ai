"""Live game clock for the paper trader. It follows the clock reader's files (clock_ocr.join.clock_dir) as they grow and
gives each live game the same as-of clock the backtest uses: same cleaning, period mapping and stream-delay
anchors (ebball.clock.game_time; the batch version is ebball.clock.join.build_clocks).

Each update rebuilds a live game's GameClock from its readings so far (a few thousand per game: cheap), so
as_of(t) at the current time only uses frames received by then. One difference from the backtest: there, an
OCR reading first held as a possible glitch and confirmed by the next readings (~1.5 s later) is also used for
the moments before it was confirmed; live it only counts once confirmed.
"""

from __future__ import annotations

import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

from ebball.clock.join import Channel, _stream_key, game_channel, game_window, load_meta
from ebball.data.games import Game
from ebball.clock.game_time import Delays, GameClock, anchors, clean, periods_of, split_periods
from ebball.util import ROOT

DAY_MS = 86_400_000


class FileTail:
    """Complete lines appended to a file since the last read (a partial last line waits for its newline)."""

    def __init__(self, path: Path):
        self.path, self.pos, self.buf = path, 0, b""

    def read(self) -> list[str]:
        try:
            size = self.path.stat().st_size
        except FileNotFoundError:
            return []
        if size <= self.pos:
            return []
        with open(self.path, "rb") as f:
            f.seek(self.pos)
            data = self.buf + f.read(size - self.pos)
        self.pos = size
        *lines, self.buf = data.split(b"\n")
        return [x.decode("utf-8", "replace") for x in lines if x.strip()]


def _day(t_ms: int) -> str:
    return datetime.fromtimestamp(t_ms / 1000, tz=timezone.utc).strftime("%Y%m%d")


class LiveClock:
    def __init__(self, cfg_all: dict, now: int, seed_hours: float = 12.0, raw_dir: Path | None = None):
        c = cfg_all["clock_ocr"]
        self.j, self.qs, self.ots = c["join"], c["quarter_game_s"], c["ot_game_s"]
        self.dir = ROOT / c["join"]["clock_dir"]            # read-only source
        self.names = [ch["name"] for ch in c["channels"]]
        self.keys = {_stream_key(u): ch["name"] for ch in c["channels"] for u in ch["urls"]}
        self.chans: dict[str, Channel] = {}
        self.site_of: dict[str, str] = {}
        for n in self.names:
            ch = Channel()
            ch.conns.append(f"{n}:0")             # the connection already open when the files we read begin
            self.site_of[f"{n}:0"] = "?"
            self.chans[n] = ch
        self.cmap: dict[str, list] = defaultdict(list)
        self.tails: dict[Path, tuple[str, str | None, FileTail]] = {}   # path -> (day, channel or None, tail)
        self.anc: dict[str, list] = {}           # event -> its delay anchors
        self.delays = Delays([], self.site_of, default_s=self.j["default_delay_s"])
        self.poll(now, days_back=1)
        self._seed(now, seed_hours, raw_dir or ROOT / cfg_all["analysis"]["raw_dir"])

    # ---- readings

    def poll(self, now: int, days_back: int = 0) -> None:
        """Read new lines from today's files (and days_back earlier days), oldest day first."""
        for k in range(days_back, -1, -1):
            day = _day(now - k * DAY_MS)
            for n in self.names:
                p = self.dir / f"clock_{n}_{day}.jsonl"
                self.tails.setdefault(p, (day, n, FileTail(p)))
            p = self.dir / f"channel_map_{day}.jsonl"
            self.tails.setdefault(p, (day, None, FileTail(p)))
        keep = _day(now - DAY_MS)
        for p in [p for p, (d, _, _) in self.tails.items() if d < keep]:
            del self.tails[p]
        for p, (day, n, tail) in sorted(self.tails.items(), key=lambda kv: (kv[1][0], str(kv[0]))):
            for line in tail.read():
                if n is None:
                    self._map_line(line)
                else:
                    self._clock_line(n, line)

    def _clock_line(self, name: str, line: str) -> None:
        ch = self.chans[name]
        if line.startswith('{"kind":"clock"'):
            try:
                r = json.loads(line)
            except json.JSONDecodeError:
                return
            ch.add(r["t_recv"], r.get("pos_ms", 0), r["clock_s"])
        elif '"event":"connected"' in line:
            r = json.loads(line)
            cid = f"{name}:{len(ch.conns)}"
            ch.conns.append(cid)
            self.site_of[cid] = (r.get("url") or "").split("/")[2] if r.get("url") else "?"

    def _map_line(self, line: str) -> None:
        try:
            r = json.loads(line)
        except json.JSONDecodeError:
            return
        if r.get("event") and r.get("url") and _stream_key(r["url"]) in self.keys:
            self.cmap[r["event"]].append((r["t"], self.keys[_stream_key(r["url"])]))

    # ---- clocks

    def _game_anchors(self, g: Game, upto: int | None = None):
        """(readings, anchors) for a game from its readings received by `upto` (default: all so far), or None
        without a stream/period."""
        if 1 not in g.period_starts:
            return None
        ch = self.chans.get(game_channel(g, self.cmap) or "")
        if ch is None:
            return None
        lo, hi = game_window(g)
        rd, _ = clean(ch.between(lo, hi if upto is None else min(hi, upto)),
                      max_clock_s=self.j.get("max_clock_s", 300), tol_s=self.j["glitch_tol_s"])
        if not rd:
            return None
        segs = split_periods(rd)
        per = periods_of(segs, g.period_starts, self.qs, self.ots)
        return rd, anchors(segs, per, g.period_starts, self.qs, self.ots, kind=self.j["delay_anchor"])

    def _seed(self, now: int, hours: float, raw_dir: Path) -> None:
        """Delay anchors from recent games, so the first live game has its connection's delay."""
        lo = now - hours * 3_600_000
        cache = ROOT / self.j["meta_cache"]
        for p in sorted(raw_dir.glob("*.jsonl")):
            if p.stat().st_mtime * 1000 < lo:
                continue
            res = self._game_anchors(load_meta(p, cache))
            if res and res[1]:
                self.anc[p.stem] = res[1]

    def update(self, games: list[Game], now: int) -> dict[str, GameClock]:
        """Rebuild the clocks of `games` (live ones) from the readings received by `now`."""
        rds = {}
        for g in games:
            res = self._game_anchors(g, now)
            if res:
                rds[g.event] = res[0]
                self.anc[g.event] = res[1]
        cutoff = now - DAY_MS
        self.anc = {e: a for e, a in self.anc.items() if not a or a[-1][0] >= cutoff or e in rds}
        self.delays = Delays([a for v in self.anc.values() for a in v], self.site_of,
                             default_s=self.j["default_delay_s"])
        return {g.event: GameClock(rds[g.event], g.period_starts, self.delays, self.qs, self.ots,
                                   max_age_s=self.j["max_age_s"]) for g in games if g.event in rds}
