"""Ronda 2 - selección final (solo con validación 2024-25) y test ciego del portafolio diario.
Restricciones a priori: (1) Ridge (exportable a JSON y ejecutable en Node sin Python); (2) sin moneyline: en 2024-25 la prob.
'justa' de cierre sobrestima a los underdogs (sesgo favorito-longshot: local <30 %: prob 20,7 % vs gana 17,7 %), así que el
'ROI implícito por CLV' del ML está inflado y el ML real pierde; (3) conjunto 'slim' = features calculables solo con el
historial de cuotas/resultados + calendario (lo que el sistema Node podrá reconstruir)."""
import numpy as np, pandas as pd, json, itertools
from portafolio import *
P = pd.read_pickle(f"{SCR}/preds_nba2.pkl")
SLIM_T = ["tgap_mk", "tgap_r10", "mvt_r10_s", "totm_r10_s", "open_total", "day_of_season", "b2b_any", "h_rest", "a_rest",
          "a_travel", "h_travel", "mvt_l1_s", "late", "alt_home"]
SLIM_S = ["gap_mk", "gap_mo", "ml_sp_gap", "mvf_r10_d", "mvf_r30_d", "rest_d", "b2b_d", "abs_open", "wp_d", "mvf_l1_d",
          "day_of_season", "travel_d", "alt_vis"]
FEATS[("total", "slim")] = SLIM_T; FEATS[("spread", "slim")] = SLIM_S
VAL = S1[S1.date >= "2025-02-01"]; TESTS = {"2025-26": d[d.season == "2025-26"], "2026-27": d[d.season == "2026-27"]}
SETS = {"VAL": VAL, **TESTS}; GD = {k: sorted(v.date.unique()) for k, v in SETS.items()}
for mk in ["total", "spread"]:
    for sn, T in SETS.items(): P[(mk, "slim", "ridge", sn)] = wf_pred(T, mk, "slim", "ridge")
MS = {"T": ["total"], "S": ["spread"], "T+S": ["total", "spread"]}
rows = []
for (ms, mks), fs, K, thr in itertools.product(MS.items(), ["base", "ext", "slim"], [1, 2, 3], [None, 0.0]):
    r = dict(mercados=ms, feats=fs, K=K, umbral_ev=("forzado" if thr is None else thr))
    for sn, T in SETS.items():
        s = summ(portfolio(T, {m: P[(m, fs, "ridge", sn)] for m in mks}, mks, K, thr), GD[sn]); s.pop("mix", None)
        r.update({f"{sn}_{k}": v for k, v in s.items()})
    rows.append(r)
R = pd.DataFrame(rows); R.to_csv(f"{OUT}/configs_final_ridge.csv", index=False)
N_CONF_TOTAL = 300 + len(R)
# --- selección: por K (forzado), máximo ROI-CLV en VAL ---
sel = R[R.umbral_ev == "forzado"].sort_values("VAL_roi_clv", ascending=False).groupby("K").head(1).sort_values("K")
print(sel[["mercados", "feats", "K", "VAL_n", "VAL_roi_clv", "2025-26_roi_clv", "2025-26_roi", "2026-27_roi_clv", "2026-27_roi"]].to_string())
res = dict(n_configuraciones_evaluadas=N_CONF_TOTAL, sigma_total=round(SIG_T, 2), sigma_spread=round(SIG_S, 2), seleccion={})

def boot_day(b, col, B=4000, seed=0):
    rng = np.random.default_rng(seed); g = b.groupby("date")[col].agg(["sum", "count"]).values
    idx = rng.integers(0, len(g), (B, len(g))); s = g[idx, 0].sum(1) / g[idx, 1].sum(1); return float(np.std(s))

def evaluate(ms, fs, K, thr, shrink=0.0):
    mks = MS[ms]; out = {}; allb = []
    for sn, T in SETS.items():
        b = portfolio(T, {m: P[(m, fs, "ridge", sn)] for m in mks}, mks, K, thr)
        s = summ(b, GD[sn]); s["se_roi_bootstrap_dia"] = round(100 * boot_day(b, "pnl"), 2); s["se_clv_bootstrap_dia"] = round(100 * boot_day(b, "ev_close"), 2)
        mon = b.groupby("month").agg(n=("pnl", "size"), uds=("pnl", "sum"), roi_clv=("ev_close", "mean"))
        s["por_mes"] = {k: dict(n=int(v.n), unidades=round(v.uds, 2), roi_clv=round(100 * v.roi_clv, 2)) for k, v in mon.iterrows()}
        # ejecución tardía: se captura la línea cuando ya ha recorrido una fracción f del movimiento
        late = {}
        for f in [0.25, 0.5]:
            bb = b.copy(); pn = []
            for _, x in bb.iterrows():
                if x.market == "total": line = x.open_total + f * x.mv_total; res_ = x.side * (x.pts - line); clv = (1 - f) * x.side * x.mv_total; sg = SIG_T
                else: line = x.open_spread_home + f * x.mv_spread; res_ = x.side * (x.margin + line); clv = (1 - f) * x.side * x.mv_spread_h; sg = SIG_S
                pn.append((0.0 if res_ == 0 else (ODD_HT - 1 if res_ > 0 else -1.0), norm.cdf(clv / sg) * ODD_HT - 1))
            pn = np.array(pn); late[f"captura_{int(f*100)}pct_del_movimiento"] = dict(roi=round(100 * pn[:, 0].mean(), 2), roi_clv=round(100 * pn[:, 1].mean(), 2))
        s["ejecucion_tardia"] = late
        # probabilidad teórica de mes verde con el edge CLV y ~n apuestas/mes
        if sn != "VAL":
            npm = len(b) / b.month.nunique(); e = b.ev_close.mean(); sd = b.pnl.std()
            s["p_mes_verde_teorica"] = round(100 * norm.cdf(e * npm / (sd * np.sqrt(npm))), 1); s["apuestas_mes"] = round(npm, 1)
        out[sn] = s; allb.append(b.assign(set=sn))
    return out, pd.concat(allb)

for _, r in sel.iterrows():
    key = f"{r.mercados}_{r.feats}_ridge_K{r.K}_forzado"
    out, b = evaluate(r.mercados, r.feats, int(r.K), None)
    res["seleccion"][key] = out
    b[["set", "date", "home_team", "away_team", "market", "side", "pred", "pev", "open_total", "close_total", "open_spread_home",
       "close_spread_home", "pts", "margin", "pnl", "clv", "ev_close"]].to_csv(f"{OUT}/apuestas_{key}.csv", index=False)
# frontera volumen-edge con el modelo T+S slim (el que se exporta a Node), para transparencia
front = R[(R.mercados == "T+S") & (R.feats == "slim")][["K", "umbral_ev"] + [c for c in R.columns if c.startswith(("2025-26", "2026-27")) and c.split("_", 1)[1] in
        ("n", "apuestas_por_dia_con_partidos", "pct_dias_cubiertos", "roi", "se", "roi_clv", "se_clv", "clv_pos", "meses_verdes", "meses_verdes_clv", "max_dd_u")]]
res["frontera_TS_slim"] = front.to_dict(orient="records")
json.dump(res, open(f"{OUT}/resultados_final.json", "w"), indent=1, ensure_ascii=False, default=float)
pd.set_option("display.width", 300); print(front.to_string())
print(json.dumps(res["seleccion"], indent=1, ensure_ascii=False, default=float)[:9000])
