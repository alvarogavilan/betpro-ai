"""Modelos A (margen/total vs apertura) y B (dirección del movimiento apertura->cierre).
Walk-forward estricto: selección en 2024-25, test ciego 2025-26 y 2026-27 (oct-nov)."""
import numpy as np, pandas as pd, json, os, itertools
from sklearn.linear_model import Ridge
import lightgbm as lgb
OUT = os.path.dirname(os.path.abspath(__file__))
D = pd.read_parquet(f"{OUT}/features.parquet")
D = D[D.n_past > 150].copy()       # quema inicial (primeras ~2 semanas 2024-25)
ODDS = 1.91
d = D
d["gap_mk"] = -d.mk_diff - d.open_spread_home      # >0: el local recibe más puntos que su rating de mercado
d["gap_pf"] = -d.pf_diff - d.open_spread_home
d["gap_elo"] = -d.elo_diff/28 - d.open_spread_home
d["gap_mo"] = d.mk_diff - d.mo_diff                  # deriva cierre vs apertura de los ratings
d["tgap_mk"] = d.tk_sum - d.open_total
d["tgap_pf"] = d.tp_sum - d.open_total
for c in ["mar_r10", "ats_close_r10", "mvf_r10", "mvf_r30", "pf_r10", "pa_r10", "travel", "tz_shift", "road_trip", "g7", "three_in_four", "b2b", "rest"]:
    d[f"{c}_d"] = d[f"h_{c}"] - d[f"a_{c}"]
d["b2b_any"] = d.h_b2b + d.a_b2b
d["mvt_r10_s"] = d.h_mvt_r10 + d.a_mvt_r10; d["totm_r10_s"] = d.h_totm_r10 + d.a_totm_r10
d["abs_open"] = d.open_spread_home.abs()
d["pace_r10"] = d.h_pf_r10 + d.h_pa_r10 + d.a_pf_r10 + d.a_pa_r10
d["tgap_r10"] = d.pace_r10/2 - d.open_total
SP = ["gap_mk", "gap_pf", "gap_elo", "gap_mo", "rest_d", "b2b_d", "three_in_four_d", "g7_d", "travel_d", "tz_shift_d",
      "road_trip_d", "mar_r10_d", "ats_close_r10_d", "mvf_r10_d", "mvf_r30_d", "abs_open", "day_of_season"]
TO = ["tgap_mk", "tgap_pf", "tgap_r10", "b2b_any", "h_rest", "a_rest", "mvt_r10_s", "totm_r10_s", "h_travel", "a_travel",
      "three_in_four_d", "day_of_season", "open_total"]
_c = list(dict.fromkeys(SP + TO)); d[_c] = d[_c].fillna(0)
TARGETS = {("A", "spread"): "atsm_open", ("A", "total"): "totm_open", ("B", "spread"): "mv_spread", ("B", "total"): "mv_total"}

def fit_predict(train, test, model, market, kind):
    X = SP if market == "spread" else TO
    y = train[TARGETS[(model, market)]].values
    if model == "B" and market == "spread": y = -y      # >0: la línea se mueve a favor del local
    if kind == "ridge":
        m = Ridge(alpha=50.0).fit(train[X], y)
    else:
        m = lgb.LGBMRegressor(n_estimators=200, learning_rate=0.03, num_leaves=8, min_child_samples=40,
                              subsample=0.8, subsample_freq=1, colsample_bytree=0.8, verbose=-1, random_state=0).fit(train[X], y)
    return m.predict(test[X])

def settle(b, market):
    """b: filas con columna side (+1 local/over, -1 visitante/under)."""
    if market == "spread":
        res = b.side*b.atsm_open; clv = -b.side*b.mv_spread
    else:
        res = b.side*b.totm_open; clv = b.side*b.mv_total
    win = (res > 0).astype(float); push = (res == 0)
    pnl = np.where(push, 0.0, np.where(res > 0, ODDS-1, -1.0))
    return b.assign(win=win, push=push, pnl=pnl, clv=clv)

def summarize(b, all_dates=None):
    if len(b) == 0: return dict(n=0)
    nb = b[~b.push]
    days = sorted(b.date.dt.normalize().unique())
    gaps = np.diff(np.array(days, dtype="datetime64[D]")).astype(int) if len(days) > 1 else np.array([0])
    roi = b.pnl.sum()/len(b); se = b.pnl.std(ddof=1)/np.sqrt(len(b))
    m = b.groupby("month").pnl.agg(["sum", "count"])
    s = dict(n=int(len(b)), hit=round(100*nb.win.mean(), 1), roi=round(100*roi, 2), se_roi=round(100*se, 2),
             z_vs_0=round(roi/se, 2) if se > 0 else None, units=round(b.pnl.sum(), 1),
             clv_pct=round(100*(b.clv > 0).mean(), 1), clv_nonneg=round(100*(b.clv >= 0).mean(), 1),
             clv_pts=round(b.clv.mean(), 2), days=len(days), max_gap_days=int(gaps.max()),
             months_green=f"{int((m['sum'] > 0).sum())}/{len(m)}")
    if all_dates is not None:
        s["pct_game_days_with_bet"] = round(100*len(days)/len(all_dates), 1)
    return s

def select_side(test, pred, thr):
    t = test.copy(); t["pred"] = pred
    t = t[np.abs(t.pred) >= thr]; t["side"] = np.sign(t.pred).astype(int)
    return t

if __name__ == "__main__":
    S1 = d[d.season == "2024-25"]; S2 = d[d.season == "2025-26"]; S3 = d[d.season == "2026-27"]
    # validación interna en 2024-25: entrena hasta 31-ene, valida feb-jun
    tr_in = S1[S1.date < "2025-02-01"]; va_in = S1[S1.date >= "2025-02-01"]
    results = []; n_configs = 0
    THR = {"spread": [0.0, 0.25, 0.5, 0.75, 1.0, 1.5, 2.0], "total": [0.0, 0.25, 0.5, 0.75, 1.0, 1.5, 2.0]}
    for model, market, kind in itertools.product(["A", "B"], ["spread", "total"], ["ridge", "lgbm"]):
        pv = fit_predict(tr_in, va_in, model, market, kind)
        # umbrales en cuantiles de |pred| para que A y B sean comparables
        qs = [0.0, 0.5, 0.7, 0.8, 0.9, 0.95]
        thrs = np.quantile(np.abs(pv), qs)
        for q, thr in zip(qs, thrs):
            n_configs += 1
            bv = settle(select_side(va_in, pv, thr), market)
            sv = summarize(bv)
            results.append(dict(model=model, market=market, kind=kind, q=q, thr=round(float(thr), 3), **{f"val_{k}": v for k, v in sv.items()}))
    R = pd.DataFrame(results)
    pd.set_option("display.width", 250); pd.set_option("display.max_columns", 30)
    print(R[["model", "market", "kind", "q", "thr", "val_n", "val_hit", "val_roi", "val_se_roi", "val_clv_pct", "val_clv_pts"]].to_string())
    print("configs evaluated on validation:", n_configs)
    R.to_csv(f"{OUT}/validacion_2024_25.csv", index=False)
