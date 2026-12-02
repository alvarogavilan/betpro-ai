"""Ronda 2 - Volumen vs edge. Modelos de predicción del movimiento apertura->cierre en 3 mercados (total, hándicap, ML).
Walk-forward con re-ajuste MENSUAL (cada mes se entrena con todo lo anterior al día 1). Cada día se ordenan los partidos por EV
previsto (máx. 1 mercado por partido) y se toman los K mejores (K=1,2,3) con o sin umbral mínimo de EV.
Selección de configuración SOLO en validación 2024-25 (feb-jun 2025). Test ciego: 2025-26 completo y 2026-27 (20-oct a 22-nov).
Precio supuesto: margen 4,5 % -> cuota 1,914 en total/hándicap; ML cuota = 1/(p_apertura*1,045).
Métricas: ROI realizado (+SE, z), ROI implícito por CLV (EV con prob. de cierre), %CLV>0, cobertura de días, meses verdes, drawdown."""
import numpy as np, pandas as pd, json, os, itertools, warnings
from scipy.stats import norm
from sklearn.linear_model import Ridge
import lightgbm as lgb
warnings.filterwarnings("ignore")
OUT = os.path.dirname(os.path.abspath(__file__))
SCR = "/tmp/claude-0/-home-user/38a4373c-1e6e-580e-b798-10ea0fb1552a/scratchpad"
MARG = 1.045; ODD_HT = 1 / (0.5 * MARG)
d = pd.read_parquet(f"{OUT}/features2.parquet")
d = d[d.n_past > 150].copy()
# ---- features derivadas (igual que ronda 1) ----
d["gap_mk"] = -d.mk_diff - d.open_spread_home; d["gap_pf"] = -d.pf_diff - d.open_spread_home
d["gap_elo"] = -d.elo_diff / 28 - d.open_spread_home; d["gap_mo"] = d.mk_diff - d.mo_diff
d["tgap_mk"] = d.tk_sum - d.open_total; d["tgap_pf"] = d.tp_sum - d.open_total
for c in ["mar_r10", "ats_close_r10", "mvf_r10", "mvf_r30", "travel", "tz_shift", "road_trip", "g7", "three_in_four", "b2b", "rest"]:
    d[f"{c}_d"] = d[f"h_{c}"] - d[f"a_{c}"]
d["b2b_any"] = d.h_b2b + d.a_b2b; d["mvt_r10_s"] = d.h_mvt_r10 + d.a_mvt_r10; d["totm_r10_s"] = d.h_totm_r10 + d.a_totm_r10
d["abs_open"] = d.open_spread_home.abs(); d["pace_r10"] = d.h_pf_r10 + d.h_pa_r10 + d.a_pf_r10 + d.a_pa_r10
d["tgap_r10"] = d.pace_r10 / 2 - d.open_total
SP_B = ["gap_mk", "gap_pf", "gap_elo", "gap_mo", "rest_d", "b2b_d", "three_in_four_d", "g7_d", "travel_d", "tz_shift_d",
        "road_trip_d", "mar_r10_d", "ats_close_r10_d", "mvf_r10_d", "mvf_r30_d", "abs_open", "day_of_season"]
TO_B = ["tgap_mk", "tgap_pf", "tgap_r10", "b2b_any", "h_rest", "a_rest", "mvt_r10_s", "totm_r10_s", "h_travel", "a_travel",
        "three_in_four_d", "day_of_season", "open_total"]
NEW_SP = ["ml_sp_gap", "open_lg", "alt_vis", "a_prev_alt", "rev_h", "wp_d", "wp_l10_d", "tank_d", "race_d", "mvf_l1_d", "mvp_l1_d",
          "bk_rel", "post", "early_tip", "late_tip"]
NEW_TO = ["alt_home", "alt_vis", "a_prev_alt", "h_prev_alt", "tank_any", "late", "mvt_l1_s", "totm_l1_s", "bk_rel", "post",
          "early_tip", "late_tip", "abs_open"]
FEATS = {("total", "base"): TO_B, ("total", "ext"): TO_B + NEW_TO, ("spread", "base"): SP_B, ("spread", "ext"): SP_B + NEW_SP,
         ("ml", "base"): SP_B + ["open_lg"], ("ml", "ext"): SP_B + NEW_SP}
allc = sorted(set(sum(FEATS.values(), []))); d[allc] = d[allc].fillna(0)
TGT = {"total": "mv_total", "spread": "mv_spread_h", "ml": "mv_prob"}
S1 = d[d.season == "2024-25"]
SIG_T = float((S1.pts - S1.close_total).std()); SIG_S = float((S1.margin + S1.close_spread_home).std())

def model(kind, seed=0):
    if kind == "ridge": return Ridge(alpha=50.0)
    return lgb.LGBMRegressor(n_estimators=200, learning_rate=0.03, num_leaves=8, min_child_samples=40, subsample=0.8,
                             subsample_freq=1, colsample_bytree=0.8, verbose=-1, random_state=seed)

def wf_pred(test, market, fs, kind, seed=0):
    """re-ajuste mensual expandiendo; solo datos con fecha < primer día del mes."""
    X = FEATS[(market, fs)]; y = TGT[market]; out = pd.Series(index=test.index, dtype=float)
    for mth, g in test.groupby("month"):
        tr = d[d.date < g.date.min()]
        out.loc[g.index] = model(kind, seed).fit(tr[X], tr[y]).predict(g[X])
    return out

def pred_ev(g, market, pred):
    """EV previsto apostando a la apertura en la dirección del movimiento previsto."""
    side = np.where(pred >= 0, 1, -1)
    if market == "total": p = norm.cdf(np.abs(pred) / SIG_T); ev = p * ODD_HT - 1
    elif market == "spread": p = norm.cdf(np.abs(pred) / SIG_S); ev = p * ODD_HT - 1
    else:
        po = np.where(side > 0, g.open_home_win_prob, 1 - g.open_home_win_prob)
        ev = (po + np.abs(pred)) / (po * MARG) - 1
    return side, ev

def settle(b):
    """b: filas con market, side. Resultado real, CLV y EV implícito por el cierre."""
    r = []
    for _, x in b.iterrows():
        s = x.side
        if x.market == "total":
            res = s * x.totm_open; clv = s * x.mv_total; pc = norm.cdf(clv / SIG_T); odds = ODD_HT; clvp = pc - 0.5
            pnl = 0.0 if res == 0 else (odds - 1 if res > 0 else -1.0)
        elif x.market == "spread":
            res = s * x.atsm_open; clv = s * x.mv_spread_h; pc = norm.cdf(clv / SIG_S); odds = ODD_HT; clvp = pc - 0.5
            pnl = 0.0 if res == 0 else (odds - 1 if res > 0 else -1.0)
        else:
            po = x.open_home_win_prob if s > 0 else 1 - x.open_home_win_prob
            pc = x.close_home_win_prob if s > 0 else 1 - x.close_home_win_prob
            odds = 1 / (po * MARG); won = (x.margin > 0) == (s > 0); pnl = odds - 1 if won else -1.0; clv = pc - po; clvp = clv
        r.append((pnl, clv, clvp, pc * odds - 1, odds))
    r = np.array(r) if r else np.zeros((0, 5))
    return b.assign(pnl=r[:, 0], clv=r[:, 1], clv_prob=r[:, 2], ev_close=r[:, 3], odds=r[:, 4])

def summ(b, game_days):
    if len(b) == 0: return dict(n=0)
    roi = b.pnl.mean(); se = b.pnl.std(ddof=1) / np.sqrt(len(b)); evc = b.ev_close.mean(); evse = b.ev_close.std(ddof=1) / np.sqrt(len(b))
    m = b.groupby("month").agg(u=("pnl", "sum"), e=("ev_close", "sum"))
    cum = b.sort_values("t").pnl.cumsum().values; dd = float(np.max(np.maximum.accumulate(np.r_[0, cum]) - np.r_[0, cum]))
    days = b.date.nunique()
    return dict(n=len(b), apuestas_por_dia_con_partidos=round(len(b) / len(game_days), 2), pct_dias_cubiertos=round(100 * days / len(game_days), 1),
                roi=round(100 * roi, 2), se=round(100 * se, 2), z=round(roi / se, 2), unidades=round(b.pnl.sum(), 1),
                roi_clv=round(100 * evc, 2), se_clv=round(100 * evse, 2), z_clv=round(evc / evse, 2) if evse > 0 else None,
                clv_pos=round(100 * (b.clv > 0).mean(), 1), clv_neg=round(100 * (b.clv < 0).mean(), 1),
                meses_verdes=f"{int((m.u > 0).sum())}/{len(m)}", meses_verdes_clv=f"{int((m.e > 0).sum())}/{len(m)}",
                max_dd_u=round(dd, 1), cuota_media=round(b.odds.mean(), 3),
                mix={k: int(v) for k, v in b.market.value_counts().items()})

def portfolio(T, preds, markets, K, thr):
    """preds: dict market->Series. Por partido el mercado de mayor EV previsto; por día top-K con EV>=thr."""
    cands = []
    for mk in markets:
        side, ev = pred_ev(T, mk, preds[mk].loc[T.index].values)
        cands.append(T.assign(market=mk, side=side, pev=ev, pred=preds[mk].loc[T.index].values))
    C = pd.concat(cands).sort_values("pev", ascending=False)
    C = C[~C.index.duplicated(keep="first")]
    if thr is not None: C = C[C.pev >= thr]
    C = C.sort_values(["date", "pev"], ascending=[True, False]).groupby("date").head(K)
    return settle(C)

if __name__ == "__main__":
    VAL = S1[S1.date >= "2025-02-01"]; TESTS = {"2025-26": d[d.season == "2025-26"], "2026-27": d[d.season == "2026-27"]}
    SETS = {"VAL": VAL, **TESTS}; GD = {k: sorted(v.date.unique()) for k, v in SETS.items()}
    P = {}
    for mk, fs, kind in itertools.product(["total", "spread", "ml"], ["base", "ext"], ["ridge", "lgbm"]):
        for sn, T in SETS.items():
            P[(mk, fs, kind, sn)] = wf_pred(T, mk, fs, kind)
    # precisión de los modelos de movimiento (corr pred vs real)
    acc = []
    for (mk, fs, kind, sn), p in P.items():
        T = SETS[sn]; acc.append(dict(market=mk, feats=fs, kind=kind, set=sn, corr=round(np.corrcoef(p, T[TGT[mk]])[0, 1], 3),
                                      dir_hit=round(100 * ((np.sign(p) == np.sign(T[TGT[mk]])) & (T[TGT[mk]] != 0)).sum() / (T[TGT[mk]] != 0).sum(), 1)))
    A = pd.DataFrame(acc); A.to_csv(f"{OUT}/precision_modelos_movimiento.csv", index=False)
    print(A.pivot_table(index=["market", "feats", "kind"], columns="set", values="corr").to_string())
    MSETS = {"T": ["total"], "S": ["spread"], "ML": ["ml"], "T+S": ["total", "spread"], "T+S+ML": ["total", "spread", "ml"]}
    rows = []; nconf = 0
    for (ms, mks), fs, kind, K, thr in itertools.product(MSETS.items(), ["base", "ext"], ["ridge", "lgbm"], [1, 2, 3], [None, -0.02, 0.0, 0.01, 0.02]):
        nconf += 1; r = dict(mercados=ms, feats=fs, kind=kind, K=K, umbral_ev=("forzado" if thr is None else thr))
        for sn, T in SETS.items():
            b = portfolio(T, {mk: P[(mk, fs, kind, sn)] for mk in mks}, mks, K, thr)
            s = summ(b, GD[sn]); s.pop("mix", None)
            r.update({f"{sn}_{k}": v for k, v in s.items()})
        rows.append(r)
    R = pd.DataFrame(rows); R.to_csv(f"{OUT}/configs_portafolio.csv", index=False)
    print("configuraciones de portafolio evaluadas:", nconf)
    pd.to_pickle(P, f"{SCR}/preds_nba2.pkl")
    json.dump(dict(SIG_T=SIG_T, SIG_S=SIG_S, n_configs=nconf), open(f"{SCR}/meta.json", "w"))
