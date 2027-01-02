from ebball.clock.game_time import (Delays, GameClock, Reading, anchors, clean, period_of, periods_of,
                                 split_periods)

Q, OT = 300, 180
P = {1: 0, 2: 400_000, 3: 800_000, 4: 1_200_000}   # feed period starts (ms)


def stream(period_starts=P, delay_s=6.0, tip_s=3, conn="ch1:1", stop=None):
    """One frame per second. Each period's scoreboard resets to full at feed start + delay and the clock
    runs tip_s later. stop=(q, clock_at_stop, seconds): the clock stays put that long in period q."""
    out = []
    for q, t0 in sorted(period_starts.items()):
        full = Q if q <= 4 else OT
        t, clock, held = t0 + int(delay_s * 1000), float(full), 0
        k = 0
        while True:
            out.append(Reading(t, t, clock, conn))
            if clock <= 0:
                break
            k += 1
            t += 1000
            if k > tip_s:
                if stop and stop[0] == q and clock == stop[1] and held < stop[2]:
                    held += 1
                else:
                    clock = max(0.0, clock - 1)
    return out


def delays_for(rd, period_starts=P):
    segs = split_periods(rd)
    per = periods_of(segs, period_starts, Q, OT)
    return Delays(anchors(segs, per, period_starts, Q, OT), {"ch1:1": "kick.com"})


# ---------------------------------------------------------------- cleaning

def test_clean_drops_one_sample_misread_and_keeps_resets():
    rd = [Reading(i * 1000, i * 1000, c, "a") for i, c in enumerate([272, 271, 270, 260, 269, 268])]
    rd += [Reading(280_000, 280_000, 0.0, "a"), Reading(300_000, 300_000, 300.0, "a"),
           Reading(301_000, 301_000, 299, "a")]
    kept, dropped = clean(rd)
    assert [r.clock for r in kept] == [272, 271, 270, 269, 268, 0.0, 300.0, 299]
    assert dropped == 1


def test_clean_allows_drop_after_a_gap():
    # scoreboard hidden for 20 s while the clock ran: a 20 s drop is fine
    rd = [Reading(0, 0, 250, "a"), Reading(20_000, 20_000, 230, "a")]
    assert len(clean(rd)[0]) == 2


def test_clean_reanchors_when_the_kept_reading_was_bad():
    # first reading of the connection is a misread (200 instead of 210); three consistent ones override it
    # (the bad one stays: cleaning is causal)
    rd = [Reading(0, 0, 200, "a")] + [Reading(i * 1000, i * 1000, 210 - i, "a") for i in range(1, 5)]
    kept, _ = clean(rd)
    assert [r.clock for r in kept] == [200, 209, 208, 207, 206]


def test_clean_accepts_new_connection():
    rd = [Reading(0, 0, 100, "a"), Reading(1000, 0, 150, "b")]
    assert len(clean(rd)[0]) == 2


# ---------------------------------------------------------------- periods and delay

def test_period_of_full_clock_and_mid_period():
    segs = split_periods(stream())
    assert [period_of(s, P, Q, OT) for s in segs] == [(q, P[q] + 6000) for q in (1, 2, 3, 4)]
    # joined mid-Q3 (no reset seen): the latest period the feed had started
    mid = [Reading(900_000, 0, 200, "a"), Reading(901_000, 1000, 199, "a")]
    assert period_of(mid, P, Q, OT) == (3, 900_000)


def test_period_of_pregame_scoreboard_counts_from_feed_start():
    # 5:00 shown 40 s before the feed starts Q1: frames count from the feed's start
    seg = [Reading(-40_000 + i * 1000, i * 1000, 300.0, "a") for i in range(50)]
    assert period_of(seg, P, Q, OT) == (1, 0)


def test_period_of_q1_clock_seen_before_feed_starts_q1():
    # stream's first readable Q1 frame is 4:59, 3 s before the feed marks Q1: counts from the feed's start
    seg = [Reading(-3000 + i * 1000, i * 1000, 299.0 - i, "a") for i in range(10)]
    assert period_of(seg, P, Q, OT) == (1, 0)


def test_feed_marks_q1_long_before_stream_clock():
    # feed marks Q1 at 0; the stream's first readable frame is 4:59 at +33 s. Q1 must map to period 1,
    # and the later quarters must still map to their own periods (no cascade).
    rd = [r for r in stream() if not (r.t < 33_000)]
    per = periods_of(split_periods(rd), P, Q, OT)
    assert [qt[0] for qt in per] == [1, 2, 3, 4]
    assert per[0] == (1, 33_000)


def test_next_games_quarter_is_not_this_games():
    # after this game's Q4 ended at 0.0, the next game's Q1 appears on the same stream before `closed`
    segs = split_periods(stream()) + [[Reading(1_600_000 + i * 1000, i * 1000, 300.0 - i, "ch1:1")
                                       for i in range(5)]]
    per = periods_of(segs, P, Q, OT)
    assert per[:4] == [(q, P[q] + 6000) for q in (1, 2, 3, 4)] and per[4] is None


def test_finished_period_is_not_reused_mid_period():
    # a stray mid-clock segment after Q4 already reached 0
    segs = split_periods(stream()) + [[Reading(1_560_000, 0, 120.0, "ch1:2")]]
    assert periods_of(segs, P, Q, OT)[4] is None


def test_period_of_previous_game_end_is_none():
    seg = [Reading(-30_000, 0, 0.0, "a"), Reading(-25_000, 5000, 0.0, "a")]
    assert period_of(seg, P, Q, OT) is None


def test_overtime_period():
    ps = {**P, 5: 1_600_000}
    segs = split_periods(stream(ps))
    assert period_of(segs[-1], ps, Q, OT) == (5, 1_606_000)
    assert segs[-1][0].clock == OT


def test_anchors_recover_delay_both_kinds():
    rd = stream(delay_s=6.0, tip_s=3)
    segs = split_periods(rd)
    per = periods_of(segs, P, Q, OT)
    assert [d for _, _, d in anchors(segs, per, P, Q, OT, kind="appear")] == [6.0] * 4
    # run: first frame below 5:00 is 4:59 at +4 s (tip 3 s, then one second run) -> start at +3 s... +9 s
    assert [d for _, _, d in anchors(segs, per, P, Q, OT, kind="run")] == [9.0] * 4


def test_delays_as_of_uses_only_past_anchors():
    d = Delays([(10_000, "c1", 5.0), (20_000, "c1", 7.0), (5_000, "c0", 4.0)],
               {"c1": "kick.com", "c0": "kick.com", "c2": "twitch.tv"}, default_s=6.0)
    assert d.as_of("c1", 15_000) == 5.0          # only the first c1 anchor is known
    assert d.as_of("c1", 25_000) == 6.0          # median of 5 and 7
    assert d.as_of("c1", 8_000) == 4.0           # no c1 anchor yet: same site
    assert d.as_of("c2", 99_000) == 6.0          # nothing on its site: default
    assert d.hindsight("c1") == 6.0


# ---------------------------------------------------------------- game seconds left

def test_hindsight_and_as_of_match_while_clock_runs():
    rd = stream(delay_s=6.0)
    clk = GameClock(rd, P, delays_for(rd), Q, OT)
    t = P[2] + 100_000                     # feed time 100 s after Q2 start; clock started 3 s after reset
    assert clk.hindsight(t) == 203 + 2 * Q
    assert clk.as_of(t) == 203 + 2 * Q
    assert clk.hindsight(P[4] + 290_000) == 13
    assert clk.state_as_of(t) == (2, 203 + 2 * Q)


def test_as_of_error_at_most_delay_when_clock_stops_and_restarts():
    # Q4 clock stops at 60 for 20 s: as-of keeps aging the last running frame for up to the delay,
    # and lags the restart by up to the delay
    rd = stream(delay_s=6.0, stop=(4, 60.0, 20))
    clk = GameClock(rd, P, delays_for(rd), Q, OT)
    errs = []
    for t in range(P[4], P[4] + 330_000, 500):
        h, a = clk.hindsight(t), clk.as_of(t)
        if h is not None and a is not None:
            errs.append(a - h)
    assert min(errs) >= -7.0 and max(errs) <= 7.0
    assert sum(abs(e) > 1.5 for e in errs) <= 4 * 6 + 4   # only around the stop and the restart


def test_no_clock_when_frames_stop():
    rd = [r for r in stream() if not (P[3] + 100_000 <= r.t <= P[3] + 140_000)]   # 40 s without frames
    clk = GameClock(rd, P, delays_for(rd), Q, OT, max_age_s=6.0)
    assert clk.as_of(P[3] + 130_000) is None
    assert clk.hindsight(P[3] + 120_000) is None


def test_buzzer_when_scoreboard_vanishes_before_zero():
    rd = [r for r in stream(delay_s=6.0, tip_s=3) if not (r.t > P[4] and r.clock < 0.5)]
    rd[-1] = Reading(rd[-1].t, rd[-1].pos, 0.4, rd[-1].conn)          # last frame shows 0.4
    clk = GameClock(rd, P, delays_for(rd), Q, OT)
    assert abs(clk.buzzer() - (P[4] + 302_000 + 400)) < 1


def test_buzzer_is_feed_time_of_final_zero():
    rd = stream(delay_s=6.0, tip_s=3)
    clk = GameClock(rd, P, delays_for(rd), Q, OT)
    # Q4 clock hits 0.0 at stream P4 + 6 + 303 s -> feed P4 + 303 s
    assert clk.buzzer() == P[4] + 303_000
