"""Backtest samples: one row per sample_s of feed time with an as-of game clock, from Q1 start to the buzzer.

Each row: score difference (feed, as of t), period and game seconds left (as-of; hindsight kept for fitting and
stage labels only), market home probability (mids), cheapest buy price and size for each side. Plus 1 s rows
("fine") in Q4/OT once the as-of clock is <= fine_g_s: the rows the entry rule steps through.
Built once from the raw files (slow: full order books) and cached per game in pricing_v3.cache_dir (work_dir).

Also the fitting helpers: fit_window (ClockModel by maximum likelihood on one window), stage labels, log loss.
"""

from __future__ import annotations

import json
import math
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from ebball.clock.join import build_clocks, select_games
from ebball.data import market
from ebball.data.games import load_game
from ebball.model.winprob import ClockModel, fit_clock
from ebball.strategy.fills import buy
from ebball.util import ROOT


CACHE_VERSION = 2
# row fields: t (ms), q (period shown, as-of), g (as-of game s left), gh (hindsight, or None), fq/fe (feed period,
# seconds since it started: the v2 estimate's inputs), d (home - away), mkt (home prob), bh/sh, ba/sa (buy px/size)
FIELDS = ("t", "q", "g", "gh", "fq", "fe", "d", "mkt", "bh", "sh", "ba", "sa")
# fine rows: every fine_s in Q4/OT once the as-of clock is <= fine_g_s (trading window + lookback for the guard)
FINE = ("t", "q", "g", "d", "mkt", "bh", "sh", "ba", "sa")


def _game_rows(args: tuple) -> dict:
    """Worker: full game file (order book) -> rows at the given times."""
    path, size, clock_rows, fine_rows = args
    g = load_game(Path(path))
    out = {"v": CACHE_VERSION, "size": size, "event": g.event, "start_date": g.start_date}
    y, p0 = market.outcome(g), market.pregame_p(g)
    if not g.series or y is None or p0 is None:
        return {**out, "usable": False}
    rows = []
    for t, q, ga, gh, fq, fe in clock_rows:
        h, a = market.score_at(g, t)
        mk = market.home_prob(g, t)
        bh, sh = buy(g, t, "home")
        ba, sa = buy(g, t, "away")
        rows.append([t, q, ga, gh, fq, fe, h - a, None if mk is None else round(mk, 4), bh, sh, ba, sa])
    fine = []
    for t, q, ga in fine_rows:
        h, a = market.score_at(g, t)
        mk = market.home_prob(g, t)
        bh, sh = buy(g, t, "home")
        ba, sa = buy(g, t, "away")
        fine.append([t, q, ga, h - a, None if mk is None else round(mk, 4), bh, sh, ba, sa])
    final = g.scores[-1]["home"] - g.scores[-1]["away"]
    return {**out, "usable": True, "y": y, "p0": round(p0, 4), "final": final,
            "periods": sorted(g.period_starts), "rows": rows, "fine": fine}


def build_cache(cfg_all: dict, rebuild: bool = False) -> None:
    c = cfg_all["pricing_v3"]
    cache = ROOT / c["cache_dir"]
    cache.mkdir(parents=True, exist_ok=True)
    games = select_games(cfg_all, cfg_all["clock_ocr"]["join"]["since"], None)
    clocks, *_ = build_clocks(cfg_all, games)
    todo = []
    for g in games:
        size = g.path.stat().st_size
        cp = cache / f"{g.event}.json"
        if not rebuild and cp.exists():
            try:
                old = json.loads(cp.read_text(encoding="utf-8"))
                if old.get("v") == CACHE_VERSION and old.get("size") == size:
                    continue
            except json.JSONDecodeError:
                pass
        clk = clocks.get(g.event)
        buzz = clk.buzzer() if clk else None
        if buzz is None or g.t_end is None:
            continue                                    # unfinished, or no buzzer seen
        rows = []
        for t in range(g.period_starts[1], int(buzz), int(c["sample_s"] * 1000)):
            st = clk.state_as_of(t)
            pa = market.period_at(g, t)
            if st is None or pa is None:
                continue
            gh = clk.hindsight(t)
            rows.append((t, st[0], round(st[1], 2), None if gh is None else round(gh, 2), pa[0], round(pa[1], 1)))
        fine = []
        for t in range(g.period_starts.get(4, int(buzz)), int(buzz), int(c["fine_s"] * 1000)):
            st = clk.state_as_of(t)
            if st is not None and st[0] >= 4 and st[1] <= c["fine_g_s"]:
                fine.append((t, st[0], round(st[1], 2)))
        todo.append((str(g.path), size, rows, fine))
    print(f"cache: {len(todo)} games to build ({len(games)} with a clock)")
    t0 = time.time()
    with ProcessPoolExecutor(max_workers=c["workers"]) as ex:
        for i, res in enumerate(ex.map(_game_rows, todo, chunksize=2)):
            (cache / f"{res['event']}.json").write_text(json.dumps(res, separators=(",", ":")), encoding="utf-8")
            if (i + 1) % 50 == 0:
                print(f"  {i + 1}/{len(todo)}  [{time.time() - t0:.0f}s]", flush=True)


def load_samples(cfg_all: dict) -> list[dict]:
    out = []
    for p in sorted((ROOT / cfg_all["pricing_v3"]["cache_dir"]).glob("*.json")):
        d = json.loads(p.read_text(encoding="utf-8"))
        if d.get("v") == CACHE_VERSION and d.get("usable") and d["rows"]:
            d["rows"] = [dict(zip(FIELDS, r)) for r in d["rows"]]
            d["fine"] = [dict(zip(FINE, r)) for r in d["fine"]]
            out.append(d)
    return sorted(out, key=lambda d: d["start_date"])


def end_margin(G: dict, q: int) -> int:
    """Margin at the end of the period being played: regulation (q <= 4) or this overtime. A period followed by
    overtime ended tied."""
    nxt = 5 if q <= 4 else q + 1
    return 0 if nxt in G["periods"] else G["final"]


def in_window(r: dict, window: str, late_g: float) -> bool:
    if window == "all":
        return True
    if r["q"] < 4:
        return False
    return window == "q4" or r["g"] <= late_g


def fit_window(games: list[dict], window: str, late_g: float) -> ClockModel:
    m0 = ClockModel(sigma=1.0)
    rows = [(r["g"], m0.z0(G["p0"]), end_margin(G, r["q"]) - r["d"])
            for G in games for r in G["rows"] if in_window(r, window, late_g)]
    return fit_clock(rows)


def logloss(p: float, y: int) -> float:
    p = min(max(p, 1e-4), 1 - 1e-4)
    return -math.log(p if y else 1 - p)


def stage_of(r: dict, late_g: float) -> str:
    if r["q"] >= 4 and r["gh"] is not None and r["gh"] <= late_g:
        return "late"
    return "q4" if r["q"] >= 4 else "early"


def in_stage(s: str, stage: str) -> bool:
    return stage == "all" or s == stage or (stage == "q4" and s == "late")
