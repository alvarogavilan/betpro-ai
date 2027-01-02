"""Game seconds left, from the stream-OCR clock (ebball.clock.reader) aligned to the score feed.

Terms
  feed time t   Our receive time of Kalshi's live_data (scores, period starts). Models run on feed time.
  reading       (t, pos, clock, conn): a scoreboard clock read from a stream frame received at t.
  delay         The stream runs behind the feed. A frame received at t shows the game moment the feed
                had at t - delay. Measured per stream connection: each reconnect (Kick or Twitch) can
                have a different delay.
  game left     Game seconds to the end of regulation: clock + (4 - q) * quarter_s in quarters 1-4, just
                the clock in overtime (q >= 5).

Two views of the same readings
  hindsight(t)  The clock at feed time t, using the frame shown around t + delay (data from the future).
                Only for fitting models and for checking accuracy.
  as_of(t)      What we know at t: the latest frame received by t, aged forward by (t - t_recv) + delay
                if the clock was running. The only view a backtest or a live trader may use.

Readings are cleaned causally (a reading is checked against earlier ones only), so the same cleaning
works live.
"""

from __future__ import annotations

import bisect
import statistics
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class Reading:
    t: int        # local receive time of the decoded frame (ms)
    pos: int      # position in the video stream (ms); restarts on reconnect
    clock: float  # seconds shown on the game clock
    conn: str     # stream connection id, e.g. "ch1:12"


# ---------------------------------------------------------------- cleaning and periods

def _elapsed_s(a: Reading, b: Reading) -> float:
    """Stream time from a to b: video position on the same connection, else receive time."""
    return ((b.pos - a.pos) if a.conn == b.conn else (b.t - a.t)) / 1000


def _follows(prev: Reading, r: Reading, tol_s: float, up_s: float, resets: tuple[float, ...]) -> bool:
    """Is r a plausible next reading after prev? Counting down no faster than stream time, a tiny
    upward wobble, or a reset to a full period clock (5:00 quarter, 3:00 overtime)."""
    if r.clock > prev.clock + up_s:
        return any(abs(r.clock - f) <= 0.5 for f in resets)
    return prev.clock - r.clock <= max(_elapsed_s(prev, r), 0) + tol_s


def clean(readings: list[Reading], max_clock_s: float = 300, tol_s: float = 2.0, up_s: float = 1.5,
          resets: tuple[float, ...] = (300.0, 180.0), confirm: int = 3) -> tuple[list[Reading], int]:
    """Drop OCR glitches such as 4:30 -> 4:20 -> 4:29 (a digit misread for one sample).

    Each reading must follow the last accepted one (see _follows). A rejected reading is held; if
    `confirm` held readings in a row follow each other, they are accepted (the earlier accepted
    reading was the bad one, or a period started while the scoreboard was hidden). The first reading of
    a new connection is accepted as is.
    Returns (kept, number dropped)."""
    out: list[Reading] = []
    held: list[Reading] = []
    dropped = 0
    for r in readings:
        if not 0 <= r.clock <= max_clock_s:
            dropped += 1
            continue
        last = out[-1] if out else None
        if last is None or r.conn != last.conn or _follows(last, r, tol_s, up_s, resets):
            out.append(r)
            dropped += len(held)
            held = []
            continue
        if held and not _follows(held[-1], r, tol_s, up_s, resets):
            dropped += len(held)
            held = []
        held.append(r)
        if len(held) >= confirm:
            out.extend(held)
            held = []
    return out, dropped + len(held)


def split_periods(readings: list[Reading], up_s: float = 1.5) -> list[list[Reading]]:
    """Split cleaned readings at clock resets (the clock jumps up = a new period started)."""
    segs: list[list[Reading]] = []
    for r in readings:
        if segs and r.clock <= segs[-1][-1].clock + up_s:
            segs[-1].append(r)
        else:
            segs.append([r])
    return segs


def full_clock(q: int, quarter_s: float, ot_s: float) -> float:
    return quarter_s if q <= 4 else ot_s


def period_of(seg: list[Reading], period_starts: dict[int, int], quarter_s: float, ot_s: float,
              finished: frozenset[int] = frozenset(), match_s: float = 120.0, start_s: float = 15.0
              ) -> tuple[int, int] | None:
    """(feed period, receive time from which the segment counts as that period), or None.

    Starts near a full clock (quarter: within start_s of 5:00; overtime: 3:00): a new period, matched
    to the feed's start of that kind nearest to when the segment's clock started (within match_s;
    period starts are >= 5 min apart, so at most one fits). The reference frame is the first one,
    or, if no start fits it (scoreboard left at 5:00 before a late tip), the first frame with the clock
    running. Typical offsets: Q2-Q4 ~5-10 s (feed ahead of the stream), Q1 up to ~35 s (the feed marks
    Q1 before the stream's clock appears). Frames before max(feed start, reference frame) don't count.
    No fit: not this game's period (e.g. the next game's Q1 on the same stream before `closed`).
    Starts mid-period (stream joined late, reconnect): the latest period the feed had started when the
    first frame arrived; None before the game's first period (previous game's final 0.0) or for a clock
    above the period's full length.
    Never a period in `finished` (an earlier segment of it already reached 0).
    Only feed data up to the returned receive time is used, so this works live."""
    r0 = seg[0]
    near_start = r0.clock >= quarter_s - start_s
    for full, ot, ok in ((quarter_s, False, near_start), (ot_s, True, abs(r0.clock - ot_s) <= 0.5)):
        if not ok:
            continue
        cands = [(q, t0) for q, t0 in period_starts.items() if (q >= 5) == ot and q not in finished]
        run = next((r for r in seg if r.clock < full - 0.5), None)
        for ref in (r0, run):
            if ref is None:
                continue
            t_start = ref.t - (full - ref.clock) * 1000
            c = sorted((abs(t0 - t_start), q, t0) for q, t0 in cands)
            if c and c[0][0] <= match_s * 1000:
                return c[0][1], max(c[0][2], ref.t)
    if near_start:
        return None
    started = [q for q, t0 in period_starts.items() if t0 <= r0.t]
    if not started:
        return None
    q = max(started)
    if q in finished or r0.clock > full_clock(q, quarter_s, ot_s):
        return None
    return q, r0.t


def periods_of(segs: list[list[Reading]], period_starts: dict[int, int], quarter_s: float, ot_s: float
               ) -> list[tuple[int, int] | None]:
    """period_of for each segment in order. A period is finished once one of its segments ends at <= 1 s
    (the scoreboard often disappears at 0.1-0.6)."""
    out, finished = [], set()
    for s in segs:
        qt = period_of(s, period_starts, quarter_s, ot_s, frozenset(finished))
        out.append(qt)
        if qt and s[-1].clock <= 1.0:
            finished.add(qt[0])
    return out


# ---------------------------------------------------------------- stream delay

def anchors(segs: list[list[Reading]], periods: list[tuple[int, int] | None], period_starts: dict[int, int],
            quarter_s: float, ot_s: float, kind: str = "appear", window_s: float = 20.0
            ) -> list[tuple[int, str, float]]:
    """(t, conn, delay_s) per segment that starts with the period's full clock (5:00 or OT 3:00).

    kind "appear": first full-clock frame received - feed period_start (the scoreboard reset).
    kind "run":    moment the clock started running on the stream (first frame below full, minus the
                   game time already run) - feed period_start. Includes the inbound/tip pause, if the
                   feed marks the period at the reset rather than at the tip.
    Anchors more than window_s from the period start are dropped (e.g. a scoreboard left at 5:00)."""
    out = []
    for seg, qt in zip(segs, periods):
        if qt is None:
            continue
        q = qt[0]
        full = full_clock(q, quarter_s, ot_s)
        if seg[0].clock < full - 0.5:
            continue
        t0 = period_starts[q]
        if kind == "appear":
            r, t = seg[0], seg[0].t
        else:
            r = next((r for r in seg if r.clock < full - 0.5), None)
            if r is None or r.clock < full - 10:
                continue
            t = r.t - (full - r.clock) * 1000
        d = (t - t0) / 1000
        if 0 <= d <= window_s:
            out.append((int(t), r.conn, d))
    return out


class Delays:
    """Stream delay per connection, from anchors (any number of games).

    hindsight(conn): median of all the connection's anchors.
    as_of(conn, t): median of its last `recent` anchors received by t. Before the connection has
    any, the last `recent` anchors on the same site (kick/twitch) by t, then `default_s`."""

    def __init__(self, anchor_list: list[tuple[int, str, float]], site_of: dict[str, str],
                 default_s: float = 6.0, recent: int = 8):
        self.default_s, self.recent, self.site_of = default_s, recent, site_of
        self.by_conn: dict[str, list[tuple[int, float]]] = {}
        self.by_site: dict[str, list[tuple[int, float]]] = {}
        for t, conn, d in sorted(anchor_list):
            self.by_conn.setdefault(conn, []).append((t, d))
            self.by_site.setdefault(site_of.get(conn, "?"), []).append((t, d))
        self._med = {c: statistics.median(d for _, d in v) for c, v in self.by_conn.items()}

    def hindsight(self, conn: str) -> float:
        if conn in self._med:
            return self._med[conn]
        site = self.by_site.get(self.site_of.get(conn, "?"))
        return statistics.median(d for _, d in site) if site else self.default_s

    def as_of(self, conn: str, t: int) -> float:
        for v in (self.by_conn.get(conn), self.by_site.get(self.site_of.get(conn, "?"))):
            if v:
                i = bisect.bisect_right(v, (t, float("inf")))
                if i:
                    return statistics.median(d for _, d in v[max(0, i - self.recent):i])
        return self.default_s


# ---------------------------------------------------------------- one game's clock

@dataclass(slots=True)
class _Pt:
    t: int          # receive time
    f: float        # feed time of the shown moment (hindsight delay)
    left: float     # game seconds left
    floor: float    # game seconds left at the end of this period
    running: bool   # clock was counting down at this frame (from earlier frames only)
    seg: int
    delay_c: float  # as-of delay for this frame (s)
    q: int          # period shown


class GameClock:
    """Game seconds left for one game, from its stream's readings (cleaned, in receive order,
    restricted to this game's time window on its channel)."""

    def __init__(self, readings: list[Reading], period_starts: dict[int, int], delays: Delays,
                 quarter_s: float = 300, ot_s: float = 180, max_age_s: float = 6.0, run_gap_s: float = 2.0):
        self.max_age_ms = int(max_age_s * 1000)
        self.pts: list[_Pt] = []
        self.unmapped = 0
        self.segs = split_periods(readings)
        self.periods = periods_of(self.segs, period_starts, quarter_s, ot_s)
        for k, (seg, qt) in enumerate(zip(self.segs, self.periods)):
            if qt is None:
                self.unmapped += len(seg)
                continue
            q, t_from = qt
            base = (4 - q) * quarter_s if q <= 4 else 0.0
            prev = None
            for r in seg:
                run = prev is not None and r.clock < prev.clock and 0 < _elapsed_s(prev, r) <= run_gap_s
                prev = r
                if r.t < t_from:
                    self.unmapped += 1
                    continue
                self.pts.append(_Pt(r.t, r.t - delays.hindsight(r.conn) * 1000, r.clock + base, base, run, k,
                                    delays.as_of(r.conn, r.t), q))
        self._t = [p.t for p in self.pts]
        self._by_f = sorted(range(len(self.pts)), key=lambda i: self.pts[i].f)
        self._f = [self.pts[i].f for i in self._by_f]

    def hindsight(self, t: int) -> float | None:
        """Game seconds left at feed time t (uses frames received up to ~delay after t)."""
        j = bisect.bisect_right(self._f, t) - 1
        if j < 0:
            return None
        i = self._by_f[j]
        p = self.pts[i]
        if t - p.f > self.max_age_ms:
            return None
        nxt = self.pts[i + 1] if i + 1 < len(self.pts) else None
        if nxt is not None and nxt.seg == p.seg and nxt.left < p.left:   # clock ran after this frame
            return max(p.left - (t - p.f) / 1000, nxt.left)
        return p.left

    def as_of(self, t: int) -> float | None:
        """Game seconds left at feed time t, from frames received by t only."""
        s = self.state_as_of(t)
        return s[1] if s else None

    def state_as_of(self, t: int) -> tuple[int, float] | None:
        """(period shown, game seconds left) at feed time t, from frames received by t only. In overtime
        the seconds left are the OT period's."""
        i = bisect.bisect_right(self._t, t) - 1
        if i < 0:
            return None
        p = self.pts[i]
        if t - p.t > self.max_age_ms:
            return None
        if p.running:
            return p.q, max(p.left - (t - p.t) / 1000 - p.delay_c, p.floor)
        return p.q, p.left

    def buzzer(self) -> float | None:
        """Feed time of the final buzzer (hindsight delay): the first 0.0 frame of the last period seen, or
        the last frame plus its clock when the scoreboard disappears at 0.1-1.0. None if the last frame
        isn't the end of Q4 / overtime."""
        if not self.pts or self.pts[-1].floor != 0 or self.pts[-1].left > 1.0:
            return None
        last = self.pts[-1]
        first0 = next((p for p in self.pts if p.seg == last.seg and p.left <= 0), None)
        return first0.f if first0 else last.f + last.left * 1000
