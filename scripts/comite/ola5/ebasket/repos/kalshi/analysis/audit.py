"""Audit of the paper-traded rule: regenerates every number and figure in README.md and WRITEUP.md.

Reads (never writes) the collector's data under paths.data_root; writes results/ (public, no signal parameters)
and work_dir/audit_full.json (private, gitignored).

Inputs
  pricing_v3.cache_dir     per-game samples built from the raw data (python -m analysis.build_samples)
  audit.original_cache     the first run's sample cache: reproducibility check, read-only
  audit.paper_trades       the paper trader's log, cut at audit.paper_until
  analysis.raw_dir         first line of each game file (market tickers), for official settlement
  audit.settlements        Kalshi's official results (python -m analysis.fetch_settlements)

Periods (one trade per game; P&L per contract after fees; 95% bootstrap CIs)
  IS      frozen model applied to the development games it was fitted on
  OOS     10-fold cross-validation on the development games (model refit without the test block)
  WF      walk-forward: each block predicted by a model fitted on earlier blocks only
  REPLAY  the backtest run over the paper-period games with the frozen model (what the backtest predicted)
  PAPER   the paper trader's own log

Usage: python -m analysis.audit [--until ISO|none]
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from datetime import datetime
from pathlib import Path

import numpy as np

from ebball.backtest.metrics import bootstrap, fmt, summarize
from ebball.backtest.replay import run_rule
from ebball.backtest.samples import CACHE_VERSION, FIELDS, FINE, fit_window, in_stage, logloss, stage_of
from ebball.backtest.splits import contiguous_folds
from ebball.config import assert_writable
from ebball.model.winprob import ClockModel
from ebball.strategy.fees import fee_per_contract, fee_per_contract_fine, fee_unrounded
from ebball.util import ROOT, load_config

COLORS = {"market": "#257de0", "model": "#f47230", "oos": "#9a9a9a", "replay": "#257de0", "paper": "#f47230",
          "ink": "#191919", "ink2": "#666666", "grid": "#e7e7e7"}


def iso_ms(s: str) -> int:
    return int(datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp() * 1000)


def load_cache(d: Path) -> dict[str, dict]:
    out = {}
    for p in sorted(Path(d).glob("*.json")):
        x = json.loads(p.read_text(encoding="utf-8"))
        if x.get("v") == CACHE_VERSION and x.get("usable") and x["rows"]:
            x["rows"] = [dict(zip(FIELDS, r)) for r in x["rows"]]
            x["fine"] = [dict(zip(FINE, r)) for r in x["fine"]]
            out[x["event"]] = x
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--until", default=None, help="paper cut-off (ISO); 'none' = everything so far; "
                                                  "default audit.paper_until")
    args = ap.parse_args()
    cfg = load_config(require_signal=True)
    A, PC, C3 = cfg["audit"], cfg["paper"], cfg["pricing_v3"]
    until = A["paper_until"] if args.until is None else (None if args.until.lower() == "none" else args.until)
    until_ms = iso_ms(until) if until else 2 ** 62
    paper_start_ms = iso_ms(A["paper_start"])
    ev_min, n_c, rate, late = PC["ev_min_c"] / 100, PC["order_contracts"], PC["taker_fee_rate"], PC["late_g_s"]
    frozen = ClockModel(**PC["model"])
    res_dir = assert_writable(A["results_dir"], cfg)
    fig_dir = res_dir / "figures"
    fig_dir.mkdir(parents=True, exist_ok=True)
    private = assert_writable(Path(cfg["paths"]["work_dir"]) / "audit_full.json", cfg)
    OUT: dict = {"paper_until": until}

    def rr(G, model):
        return run_rule(G, model, ev_min, n_c, rate, late)

    new = load_cache(ROOT / C3["cache_dir"])
    old = load_cache(Path(A["original_cache"]))
    dev_ids = sorted(old, key=lambda e: old[e]["start_date"])
    print(f"original cache: {len(old)} usable games; rebuilt cache: {len(new)} usable games")

    # ---- 0. reproducibility of the sample cache
    same, diff, missing = 0, [], []
    for e in dev_ids:
        if e not in new:
            missing.append(e)
            continue
        a, b = old[e], new[e]
        if a["rows"] == b["rows"] and a["fine"] == b["fine"] and a["y"] == b["y"] and a["p0"] == b["p0"]:
            same += 1
        else:
            diff.append(e)
    OUT["cache_repro"] = {"dev_games": len(dev_ids), "identical": same, "different": diff, "missing_in_rebuild": missing}
    print(f"cache reproducibility: {same}/{len(dev_ids)} identical, {len(diff)} different, {len(missing)} missing")
    dev = [new.get(e, old[e]) for e in dev_ids]
    OUT["dev_games"] = {"n": len(dev), "first_start": dev[0]["start_date"], "last_start": dev[-1]["start_date"]}

    # ---- settlement: the feed's outcome vs Kalshi's official result
    kal = {}
    with open(A["settlements"], encoding="utf-8") as f:
        for line in f:
            m = json.loads(line)
            kal[m["ticker"]] = m

    def official(ev: str) -> tuple[float | None, str]:
        """Official home payout (1 / 0 / settlement value if cancelled) from the home market's result."""
        with open(Path(cfg["analysis"]["raw_dir"]) / f"{ev}.jsonl", encoding="utf-8") as f:
            s = json.loads(f.readline())
        home = (s.get("milestone_details") or {}).get("home_team_name")
        hm = next((m["ticker"] for m in s.get("markets") or [] if m.get("yes_sub_title") == home), None)
        k = kal.get(hm)
        if k is None:
            return None, "not found"
        if k["result"] in ("yes", "no"):
            return (1.0 if k["result"] == "yes" else 0.0), k["result"]
        return float(k["settlement_value_dollars"]), k["result"]

    # ---- the frozen model refits exactly on the development games
    refit = fit_window(dev, "all", late)
    OUT["frozen_model_refit_matches"] = bool(abs(refit.sigma - frozen.sigma) < 5e-6 and abs(refit.beta - frozen.beta) < 5e-6
                                             and refit.c == frozen.c)
    print(f"frozen model refits exactly on the development games: {OUT['frozen_model_refit_matches']}")

    # ---- IS, OOS (10-fold CV), walk-forward
    is_tr = [t for G in dev if (t := rr(G, frozen))]
    folds = contiguous_folds(dev, C3["cv_folds"])
    oos_tr, wf_tr = [], []
    oos_model: dict[str, ClockModel] = {}
    for i, test in enumerate(folds):
        m = fit_window([G for j, f in enumerate(folds) if j != i for G in f], "all", late)
        for G in test:
            oos_model[G["event"]] = m
            if (t := rr(G, m)):
                oos_tr.append(t)
        if i > 0:
            mw = fit_window([G for f in folds[:i] for G in f], "all", late)
            wf_tr += [t for G in test if (t := rr(G, mw))]

    # ---- paper trades and paper-period games
    ent, stl = {}, {}
    with open(A["paper_trades"], encoding="utf-8") as f:
        for line in f:
            try:
                r = json.loads(line)
            except json.JSONDecodeError:
                continue
            if r.get("rule") == A["paper_rule"]:
                (ent if r["kind"] == "entry" else stl)[r["event"]] = r
    pap = []
    for ev, e in ent.items():
        s = stl.get(ev)
        if s is None or e["t"] >= until_ms:
            continue
        pap.append({"event": ev, "t": e["t"], "side": e["side"], "px": e["px"], "sz": e["sz"], "fee": e["fee"],
                    "p": e["p"], "ev": e["ev"], "win": s["win"], "pnl": s["pnl"], "g": e["g"], "mkt": e["mkt"],
                    "px_1s": s.get("px_1s"), "sz_1s": s.get("sz_1s")})
    pap.sort(key=lambda x: x["t"])
    other = {}                                       # the other paper rules, same period (WRITEUP)
    with open(A["paper_trades"], encoding="utf-8") as f:
        recs = [json.loads(line) for line in f if line.strip().endswith("}")]
    for rule in sorted({r["rule"] for r in recs} - {A["paper_rule"]}):
        e_ = {r["event"]: r for r in recs if r["rule"] == rule and r["kind"] == "entry"}
        s_ = {r["event"]: r for r in recs if r["rule"] == rule and r["kind"] == "settle"}
        other[rule] = summarize([{"pnl": s_[ev]["pnl"], "px": e["px"], "fee": e["fee"], "win": s_[ev]["win"]}
                                 for ev, e in e_.items() if ev in s_ and e["t"] < until_ms], f"Paper, rule {rule}")
    paper_games = {p.stem for p in Path(A["paper_games_dir"]).glob("*.jsonl")}
    replay_games = [new[e] for e in sorted(paper_games - set(A["replay_exclude"]),          # ties: by ticker
                                           key=lambda e: (new[e]["start_date"] if e in new else "", e))
                    if e in new and e not in old and new[e]["rows"][0]["t"] >= paper_start_ms - 3_600_000
                    and new[e]["rows"][-1]["t"] < until_ms]
    rep_tr = [t for G in replay_games if (t := rr(G, frozen))]
    rep_by, pap_by = {t["event"]: t for t in rep_tr}, {t["event"]: t for t in pap}
    rg = {G["event"] for G in replay_games}
    if pap:
        OUT["paper_period"] = {"replay_games": len(replay_games), "paper_trades": len(pap),
                               "days": (pap[-1]["t"] - pap[0]["t"]) / 86_400_000,
                               "trades_per_day": len(pap) / max(1e-9, (pap[-1]["t"] - pap[0]["t"]) / 86_400_000)}

    # ---- settlement check on every game in either set
    settle = {}
    for name, evs in (("development games", dev_ids), ("paper-period games", sorted(rg | set(pap_by)))):
        cnt, bad = Counter(), []
        for ev in evs:
            y_feed = (new.get(ev) or old.get(ev) or {}).get("y")
            if y_feed is None and ev in pap_by:
                w = pap_by[ev]
                y_feed = w["win"] if w["side"] == "home" else 1 - w["win"]
            yo, res = official(ev)
            if yo is None:
                cnt["no official result"] += 1
            elif yo == y_feed:
                cnt["match"] += 1
            else:
                cnt["MISMATCH"] += 1
                bad.append({"event": ev, "feed_home_win": y_feed, "official_home_payout": yo, "result": res})
        settle[name] = {"counts": dict(cnt), "mismatches": bad}
    OUT["settlement_check"] = settle

    def official_pnl(tr: list[dict]) -> list[dict]:
        out = []
        for t in tr:
            yo, _ = official(t["event"])
            if yo is None:
                out.append(t)
                continue
            w = yo if t["side"] == "home" else 1 - yo
            out.append({**t, "win": w, "pnl": w - t["px"] - t["fee"]})
        return out

    # ---- results by period
    S = {"IS": summarize(is_tr, "In-sample (dev games)"),
         "OOS": summarize(oos_tr, "Out-of-sample (10-fold CV)"),
         "WF": summarize(wf_tr, "Out-of-sample walk-forward"),
         "REPLAY": summarize(rep_tr, "Backtest replay, paper games"),
         "PAPER": summarize(pap, "Paper trading"),
         "PAPER_official": summarize(official_pnl(pap), "Paper, official settlement")}
    OUT["periods"] = S
    OUT["paper_other_rules"] = other
    print("\nP&L per contract after fees (one trade per game; 95% bootstrap CI):")
    for s in S.values():
        print("  " + fmt(s))

    # ---- fills: size at the ask, and the price 1 / 2 / 5 s later
    def fills(tr: list[dict], live: bool) -> dict:
        sz = [t["sz"] for t in tr if t["sz"] is not None]
        d = {"n": len(tr), "size_unknown": len(tr) - len(sz),
             "size_at_ask_pct": {q: float(np.percentile(sz, q)) for q in (5, 25, 50)} if sz else {}}
        lat = {}
        for dt in ((1,) if live else (1, 2, 5)):
            worse, gone, pn = 0, 0, []
            for t in tr:
                px2, _ = (t["px_1s"], t["sz_1s"]) if live else t["later"][dt]
                if px2 is None:
                    gone += 1
                    continue
                worse += px2 > t["px"]
                pn.append(t["win"] - px2 - fee_per_contract(px2, rate, n_c))
            lat[f"+{dt}s"] = {"ask_worse_pct": worse / len(tr) if tr else None, "no_ask": gone,
                              "mean_pnl_if_filled_then_c": float(np.mean(pn)) * 100 if pn else None,
                              "ci95_c": [x * 100 for x in bootstrap(pn)] if pn else None}
        d["latency"] = lat
        return d
    OUT["fills"] = {"IS": fills(is_tr, False), "OOS": fills(oos_tr, False), "REPLAY": fills(rep_tr, False),
                    "PAPER": fills(pap, True)}

    # ---- fees: the rule's cent rounding vs $0.0001 rounding vs unrounded
    OUT["fees"] = {k: {"mean_cent_rounded_c": float(np.mean([t["fee"] for t in v])) * 100,
                       "mean_fine_rounded_c": float(np.mean([fee_per_contract_fine(t["px"], rate, n_c) for t in v])) * 100,
                       "mean_unrounded_c": float(np.mean([fee_unrounded(t["px"], rate) for t in v])) * 100}
                   for k, v in (("OOS", oos_tr), ("PAPER", pap)) if v}
    OUT["fees"]["paper_fee_recomputed_mismatches"] = sum(abs(t["fee"] - fee_per_contract(t["px"], rate, n_c)) > 1e-9 for t in pap)

    # ---- paper vs replay, game by game
    both = [e for e in pap_by if e in rep_by]
    exact = [e for e in both if pap_by[e]["side"] == rep_by[e]["side"] and abs(pap_by[e]["t"] - rep_by[e]["t"]) <= 1000
             and pap_by[e]["px"] == rep_by[e]["px"]]
    differ = [e for e in both if e not in exact]
    cmp_ = {"paper_trades": len(pap), "replay_games": len(replay_games), "replay_trades": len(rep_tr),
            "paper_trades_not_in_replay_games": [e for e in pap_by if e not in rg],
            "both_traded": len(both), "same_second_side_price": len(exact),
            "paper_only": sorted(e for e in pap_by if e in rg and e not in rep_by),
            "replay_only": sorted(e for e in rep_by if e not in pap_by),
            "differing": [{"event": e, "paper": {k: pap_by[e][k] for k in ("t", "side", "px")},
                           "replay": {k: rep_by[e][k] for k in ("t", "side", "px")}} for e in differ]}
    if both:
        gap = np.array([pap_by[e]["pnl"] - rep_by[e]["pnl"] for e in both])
        opp = [e for e in differ if pap_by[e]["side"] != rep_by[e]["side"]]
        cmp_.update({
            "mean_pnl_same_games_paper_c": float(np.mean([pap_by[e]["pnl"] for e in both])) * 100,
            "mean_pnl_same_games_replay_c": float(np.mean([rep_by[e]["pnl"] for e in both])) * 100,
            "gap_paper_minus_replay_c": float(gap.mean()) * 100, "gap_ci95_c": [x * 100 for x in bootstrap(gap)],
            "identical_games_mean_pnl_c": float(np.mean([pap_by[e]["pnl"] for e in exact])) * 100 if exact else None,
            "differing_games_mean_pnl_paper_c": float(np.mean([pap_by[e]["pnl"] for e in differ])) * 100 if differ else None,
            "differing_games_mean_pnl_replay_c": float(np.mean([rep_by[e]["pnl"] for e in differ])) * 100 if differ else None,
            "opposite_side_games": len(opp),
            "opposite_side_mean_pnl_paper_c": float(np.mean([pap_by[e]["pnl"] for e in opp])) * 100 if opp else None,
            "opposite_side_mean_pnl_replay_c": float(np.mean([rep_by[e]["pnl"] for e in opp])) * 100 if opp else None})
    OUT["paper_vs_replay"] = cmp_
    print(f"\npaper vs replay: {len(pap)} paper trades, {len(rep_tr)} replay trades on {len(replay_games)} games; "
          f"both {len(both)}, identical {len(exact)}, different {len(differ)}, paper-only {len(cmp_['paper_only'])}, "
          f"replay-only {len(cmp_['replay_only'])}")

    # ---- forecasts: model vs market (log loss, Brier), per-game difference with a game-bootstrap CI
    def score_rows(games: list[dict], model_of) -> dict:
        res = {}
        for stage in ("all", "q4", "late"):
            per_game = {"model": {}, "market": {}}
            pooled = {"model": [[], []], "market": [[], []]}
            for G in games:
                m = model_of(G)
                z0 = m.z0(G["p0"])
                llm, llk = [], []
                for r in G["rows"]:
                    if r["mkt"] is None or r["gh"] is None or not in_stage(stage_of(r, late), stage):
                        continue
                    pm, pk = m.p_home(r["d"], r["g"], z0), r["mkt"]
                    for name, p in (("model", pm), ("market", pk)):
                        pooled[name][0].append(logloss(p, G["y"]))
                        pooled[name][1].append((p - G["y"]) ** 2)
                    llm.append(logloss(pm, G["y"]))
                    llk.append(logloss(pk, G["y"]))
                if llm:
                    per_game["model"][G["event"]] = np.mean(llm)
                    per_game["market"][G["event"]] = np.mean(llk)
            ids = sorted(per_game["model"])
            d = np.array([per_game["model"][e] - per_game["market"][e] for e in ids])
            lo, hi = bootstrap(d) if len(d) else (None, None)
            res[stage] = {"rows": len(pooled["model"][0]), "games": len(ids),
                          "logloss_model": float(np.mean(pooled["model"][0])), "logloss_market": float(np.mean(pooled["market"][0])),
                          "brier_model": float(np.mean(pooled["model"][1])), "brier_market": float(np.mean(pooled["market"][1])),
                          "per_game_ll_diff_model_minus_market": float(d.mean()), "ci95": [lo, hi]}
        return res

    OUT["forecast"] = {"OOS (CV, dev games)": score_rows(dev, lambda G: oos_model[G["event"]]),
                       "paper period (frozen model)": score_rows(replay_games, lambda G: frozen)}
    print("\nForecasts (log loss / Brier, model vs market; per-game log-loss difference, 95% CI):")
    for k, v in OUT["forecast"].items():
        for st, x in v.items():
            print(f"  {k:28s} {st:3s} rows {x['rows']:6d} games {x['games']:4d}  LL {x['logloss_model']:.4f} vs "
                  f"{x['logloss_market']:.4f}  Brier {x['brier_model']:.4f} vs {x['brier_market']:.4f}  "
                  f"diff {x['per_game_ll_diff_model_minus_market']:+.4f} [{x['ci95'][0]:+.4f}, {x['ci95'][1]:+.4f}]")

    OUT["calibration_bins"] = figures(fig_dir, dev, oos_model, replay_games, frozen, late, oos_tr, rep_tr, pap)

    # ---- what the model claimed at entry vs what happened
    OUT["entry_claims"] = {k: {"n": len(v), "model_p": float(np.mean([t["p"] for t in v])),
                               "price": float(np.mean([t["px"] for t in v])),
                               "won": float(np.mean([t["win"] for t in v])),
                               "claimed_ev_c": float(np.mean([t["ev"] for t in v])) * 100}
                           for k, v in (("IS", is_tr), ("OOS", oos_tr), ("REPLAY", rep_tr), ("PAPER", pap)) if v}

    # ---- outputs: public results (no parameters, no model outputs per trade) and a private full copy
    def slim(t):
        return {k: t[k] for k in ("event", "t", "side", "px", "fee", "win", "pnl")}
    for name, v in (("is", is_tr), ("oos", oos_tr), ("wf", wf_tr), ("replay", rep_tr), ("paper", pap)):
        with open(res_dir / f"trades_{name}.jsonl", "w", encoding="utf-8", newline="\n") as f:
            for t in sorted(v, key=lambda x: x["t"]):
                f.write(json.dumps(slim(t)) + "\n")
    (res_dir / "audit_results.json").write_text(json.dumps(OUT, indent=1, default=float) + "\n", encoding="utf-8")
    private.parent.mkdir(parents=True, exist_ok=True)
    private.write_text(json.dumps({**OUT, "frozen_model": PC["model"],
                                   "refit": {"sigma": refit.sigma, "beta": refit.beta, "c": refit.c}},
                                  indent=1, default=float), encoding="utf-8")
    print(f"\nwrote {res_dir.relative_to(ROOT)}/ (audit_results.json, trades_*.jsonl, figures/)")
    return 0


def figures(fig_dir: Path, dev, oos_model, replay_games, frozen, late, oos_tr, rep_tr, pap) -> dict:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    plt.rcParams.update({"font.size": 10, "axes.edgecolor": COLORS["grid"], "axes.labelcolor": COLORS["ink2"],
                         "xtick.color": COLORS["ink2"], "ytick.color": COLORS["ink2"], "axes.titlesize": 11,
                         "axes.titlecolor": COLORS["ink"], "legend.frameon": False})

    def pts(games, model_of, stage):
        pm, pk, y = [], [], []
        for G in games:
            m = model_of(G)
            z0 = m.z0(G["p0"])
            for r in G["rows"]:
                if r["mkt"] is None or r["gh"] is None or not in_stage(stage_of(r, late), stage):
                    continue
                pm.append(m.p_home(r["d"], r["g"], z0))
                pk.append(r["mkt"])
                y.append(G["y"])
        return np.array(pm), np.array(pk), np.array(y)

    def curve(p, y, bins=10):
        k = np.clip(np.digitize(p, np.linspace(0, 1, bins + 1)) - 1, 0, bins - 1)
        return [(float(p[k == b].mean()), float(y[k == b].mean()), int((k == b).sum())) for b in range(bins)
                if (k == b).sum() >= 20]

    cal = {}
    fig, axes = plt.subplots(1, 3, figsize=(14, 5.2), constrained_layout=True)
    for ax, (title, games, mo, stage) in zip(axes, (
            ("Out-of-sample (CV), Q4 + overtime", dev, lambda G: oos_model[G["event"]], "q4"),
            ("Out-of-sample (CV), late game", dev, lambda G: oos_model[G["event"]], "late"),
            ("Paper period (frozen model), Q4 + OT", replay_games, lambda G: frozen, "q4"))):
        pm, pk, y = pts(games, mo, stage)
        cm, ck = curve(pm, y), curve(pk, y)
        cal[title] = {"model": cm, "market": ck, "rows": int(len(y)), "games": len(games)}
        ax.plot([0, 1], [0, 1], color=COLORS["ink2"], lw=1, ls=(0, (3, 3)), zorder=1)
        ax.plot([a for a, _, _ in ck], [b for _, b, _ in ck], "o-", color=COLORS["market"], lw=2, ms=6,
                mec="white", mew=1.5, label="Kalshi market (mid)", zorder=3)
        ax.plot([a for a, _, _ in cm], [b for _, b, _ in cm], "s-", color=COLORS["model"], lw=2, ms=6,
                mec="white", mew=1.5, label="model", zorder=3)
        ax.set_title(f"{title}\n{len(y):,} samples from {len(games)} games", loc="left")
        ax.set_xlabel("predicted P(home wins)")
        ax.set_ylabel("share of games home won")
        ax.set_xlim(0, 1)
        ax.set_ylim(0, 1)
        ax.set_aspect("equal")
        ax.grid(color=COLORS["grid"], lw=0.8)
        ax.legend(loc="upper left")
    fig.suptitle("Calibration: predicted win probability vs. how often the home team won (10 bins, >= 20 samples each)",
                 x=0.01, ha="left", color=COLORS["ink"], fontsize=12)
    fig.savefig(fig_dir / "calibration.png", dpi=130)
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(11, 4.6), constrained_layout=True)
    for name, v, col in (("Out-of-sample backtest (CV)", oos_tr, COLORS["oos"]),
                         ("Backtest replayed on the paper-period games", rep_tr, COLORS["replay"]),
                         ("Paper trading", pap, COLORS["paper"])):
        v = sorted(v, key=lambda x: x["t"])
        cum = np.cumsum([t["pnl"] * 100 for t in v])
        ax.plot(range(1, len(v) + 1), cum, color=col, lw=2, label=f"{name} ({len(v)} trades)")
        ax.annotate(f"{cum[-1]:+.0f}c", (len(v), cum[-1]), xytext=(6, 0), textcoords="offset points",
                    va="center", color=COLORS["ink"], fontsize=9)
    ax.axhline(0, color=COLORS["ink2"], lw=1)
    ax.grid(color=COLORS["grid"], lw=0.8)
    ax.set_xlabel("trade number (time order)")
    ax.set_ylabel("cumulative P&L, cents per contract")
    ax.set_title("Cumulative P&L after fees, one contract per trade", loc="left")
    ax.legend(loc="upper left")
    fig.savefig(fig_dir / "equity.png", dpi=130)
    plt.close(fig)
    return cal


if __name__ == "__main__":
    raise SystemExit(main())
