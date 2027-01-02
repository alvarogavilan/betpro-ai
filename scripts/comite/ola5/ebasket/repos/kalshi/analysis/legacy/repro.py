"""Re-run the earlier pre-registered tests from the raw data, one game at a time (low memory).

  v1 frozen test   games scheduled in [pricing.test_since, pricing_v2.dev_until): the frozen v1 model, late game,
                   |model - mid| >= the edge threshold, 1 contract, the score known at t only. Fee three ways:
                   unrounded (as v1 charged it), rounded up to the cent per 1-contract order, and to $0.0001.
  v2 holdout       games scheduled in [pricing_v2.dev_until, LAST_V2_GAME): the frozen v2 rule.
  latency          for websocket games in the paper period (every 3rd): time from our receive of an isolated score
                   to the first >= 1c price move toward the scorer (negative = the market moved first).
Writes results/repro_tests.json (aggregates only).

Usage: python -m analysis.legacy.repro [--low-priority]
"""

from __future__ import annotations

import argparse
import json
import time
from datetime import datetime
from pathlib import Path

import numpy as np

from analysis.build_samples import background_priority
from analysis.legacy import v1, v2
from analysis.legacy.latency import score_obs
from ebball.config import assert_writable
from ebball.data import market
from ebball.data.games import load_game
from ebball.strategy.fees import fee_per_contract, fee_per_contract_fine, fee_unrounded
from ebball.util import load_config

LAST_V2_GAME = "2026-12-07T01:16:51Z"     # the v2 holdout ran once on games scheduled before this
LAT = ("2026-12-07T16:00:00Z", "2026-12-10T18:00:00Z")
LAT_EVERY = 3


def ms(s: str) -> int:
    return int(datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp() * 1000)


def ci(v, b=10_000, seed=20261210):
    v = np.asarray(v, float)
    m = v[np.random.default_rng(seed).integers(0, len(v), size=(b, len(v)))].mean(1)
    return [float(np.quantile(m, q)) * 100 for q in (.025, .975, .05, .95)]


def summ(pnl):
    if not pnl:
        return {"n": 0}
    c = ci(pnl)
    return {"n": len(pnl), "mean_c": float(np.mean(pnl)) * 100, "ci95_c": c[:2], "ci90_c": c[2:]}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--low-priority", action="store_true")
    args = ap.parse_args()
    if args.low_priority:
        background_priority()
    cfg = load_config(require_signal=True)
    p1 = {**cfg["pricing"], "market_lead_ms": 0}          # the score as known at t (no assumed market lead)
    c2 = cfg["pricing_v2"]
    out_path = assert_writable(Path(cfg["audit"]["results_dir"]) / "repro_tests.json", cfg)
    r1 = (ms(cfg["pricing"]["test_since"]), ms(c2["dev_until"]))
    r2 = (ms(c2["dev_until"]), ms(LAST_V2_GAME))
    lat_r = (ms(LAT[0]), ms(LAT[1]))
    files = []
    for p in sorted(Path(cfg["analysis"]["raw_dir"]).glob("KX*.jsonl")):
        with open(p, encoding="utf-8") as f:
            s = json.loads(f.readline())
        files.append((ms(s["start_date"]), p))
    files.sort()
    model1 = v1.frozen_model(p1)
    thr = p1["edge_threshold_c"] / 100
    model2, pre2 = v2.frozen(c2)
    f2 = c2["frozen"]
    v1_tr, v2_tr, lat = [], [], []
    n1 = n2 = lat_seen = 0
    t0 = time.time()
    for k, (st, p) in enumerate(files):
        in1, in2, in_lat = r1[0] <= st < r1[1], r2[0] <= st < r2[1], lat_r[0] <= st < lat_r[1]
        if in_lat:
            lat_seen += 1
            in_lat = lat_seen % LAT_EVERY == 0
        if not (in1 or in2 or in_lat):
            continue
        g = load_game(p)
        y = market.outcome(g)
        if in1 and y is not None and market.pregame_p(g) is not None:
            n1 += 1
            mu = model1.drift(market.pregame_p(g))
            for s in v1.samples(g, model1, mu, y, p1):
                if s["stage"] != "late" or s["buy_home"] is None or s["buy_away"] is None:
                    continue
                if s["model"] - s["market"] >= thr:
                    px, win = s["buy_home"], y
                elif s["market"] - s["model"] >= thr:
                    px, win = s["buy_away"], 1 - y
                else:
                    continue
                v1_tr.append({"px": px, "win": win})
                break
        if in2 and y is not None and market.pregame_p(g) is not None and 1 in g.period_starts:
            n2 += 1
            v2_tr += list(v2.strategy(model2, pre2, [g], c2, f2["ev_min_c"] / 100).values())
        if in_lat and g.mode == "ws":
            lat += [{"event": g.event, "period": r["period"], "stale_lag_ms": r["stale_lag_ms"]} for r in score_obs(g, cfg["analysis"])]
        del g
        if k % 100 == 0:
            print(f"{k}/{len(files)}  v1 games {n1} trades {len(v1_tr)} | v2 games {n2} trades {len(v2_tr)} | "
                  f"latency obs {len(lat)}  [{time.time() - t0:.0f}s]", flush=True)

    rate = cfg["pricing"]["taker_fee_rate"]
    out = {"v1": {"usable_games": n1,
                  "fee_unrounded": summ([t["win"] - t["px"] - fee_unrounded(t["px"], rate) for t in v1_tr]),
                  "fee_cent_rounded": summ([t["win"] - t["px"] - fee_per_contract(t["px"], rate, 1) for t in v1_tr]),
                  "fee_fine_rounded": summ([t["win"] - t["px"] - fee_per_contract_fine(t["px"], rate, 1) for t in v1_tr]),
                  "win": float(np.mean([t["win"] for t in v1_tr])) if v1_tr else None},
           "v2": {"usable_games": n2, **summ([t["pnl"] for t in v2_tr]),
                  "win": float(np.mean([t["win"] for t in v2_tr])) if v2_tr else None}}
    lags = [r["stale_lag_ms"] for r in lat if r["stale_lag_ms"] is not None]
    lq4 = [r["stale_lag_ms"] for r in lat if r["stale_lag_ms"] is not None and (r["period"] or 0) >= 4]
    out["latency"] = {"games": len({r["event"] for r in lat}), "observations": len(lat), "with_move": len(lags),
                      "share_market_first": float(np.mean([x < 0 for x in lags])) if lags else None,
                      "median_ms": float(np.median(lags)) if lags else None,
                      "p25_ms": float(np.percentile(lags, 25)) if lags else None,
                      "p75_ms": float(np.percentile(lags, 75)) if lags else None,
                      "q4_median_ms": float(np.median(lq4)) if lq4 else None, "q4_n": len(lq4)}
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(out, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
