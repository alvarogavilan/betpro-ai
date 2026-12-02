"""Regla elegida (por CLV en validación 2024-25, n>=120): Modelo B (movimiento del total) LightGBM, umbral q0.8.
Re-entrenado con todo 2024-25 y aplicado a ciegas a 2025-26 y 2026-27 (oct-nov). Robustez: semillas, exclusión de aperturas raras,
ROI implícito por CLV y probabilidad del resultado del tweet bajo edge cero."""
import numpy as np, pandas as pd, json, os
from scipy import stats
import lightgbm as lgb
from sklearn.linear_model import LogisticRegression
from modelo import d, TO, settle, summarize, OUT
S1 = d[d.season == "2024-25"]; tr_in = S1[S1.date < "2025-02-01"]; va_in = S1[S1.date >= "2025-02-01"]
TEST = {"2025-26": d[d.season == "2025-26"], "2026-27 (20-oct a 22-nov)": d[d.season == "2026-27"]}
def mdl(seed): return lgb.LGBMRegressor(n_estimators=200, learning_rate=0.03, num_leaves=8, min_child_samples=40, subsample=0.8,
                                        subsample_freq=1, colsample_bytree=0.8, verbose=-1, random_state=seed)
res = {}
thr = float(np.quantile(np.abs(mdl(0).fit(tr_in[TO], tr_in.mv_total).predict(va_in[TO])), 0.8))
res["umbral_puntos"] = round(thr, 3)
m = mdl(0).fit(S1[TO], S1.mv_total)
# CLV -> prob. de acierto (aprendido solo en 2024-25)
s1 = S1[S1.totm_open != 0]
lr = LogisticRegression().fit(np.c_[np.r_[s1.mv_total, -s1.mv_total]], np.r_[(s1.totm_open > 0), (s1.totm_open < 0)].astype(int))
bets_all = []
for tn, T in TEST.items():
    t = T.copy(); t["pred"] = m.predict(T[TO]); t = t[t.pred.abs() >= thr]; t["side"] = np.sign(t.pred).astype(int)
    b = settle(t, "total"); bets_all.append(b.assign(test=tn))
    s = summarize(b, sorted(T.date.unique()))
    pimp = lr.predict_proba(b[["clv"]].values)[:, 1]; s["roi_implicito_por_clv"] = round(100*(pimp*1.91-1).mean(), 2)
    s["over_pct"] = round(100*(b.side > 0).mean(), 1)
    mon = b.groupby("month").agg(n=("pnl", "size"), uds=("pnl", "sum"), hit=("win", "mean"), clv=("clv", lambda x: (x > 0).mean()))
    s["por_mes"] = {k: dict(n=int(v.n), unidades=round(v.uds, 2), acierto=round(100*v.hit, 1), clv_pct=round(100*v.clv, 1)) for k, v in mon.iterrows()}
    # sensibilidad: sin aperturas "raras" (movimiento >=8 pts, posible línea errónea/no apostable)
    s["sin_mov_extremo"] = summarize(b[b.mv_total.abs() < 8])
    # semillas
    rr = []
    for sd in range(10):
        mm = mdl(sd).fit(S1[TO], S1.mv_total); th = float(np.quantile(np.abs(mdl(sd).fit(tr_in[TO], tr_in.mv_total).predict(va_in[TO])), 0.8))
        tt = T.copy(); tt["pred"] = mm.predict(T[TO]); tt = tt[tt.pred.abs() >= th]; tt["side"] = np.sign(tt.pred).astype(int)
        ss = summarize(settle(tt, "total")); rr.append((ss["n"], ss["roi"], ss["clv_pct"]))
    rr = np.array(rr, dtype=float)
    s["semillas_0_9"] = dict(n_medio=round(rr[:, 0].mean(), 1), roi_min=rr[:, 1].min(), roi_med=round(np.median(rr[:, 1]), 2), roi_max=rr[:, 1].max(),
                             clv_min=rr[:, 2].min(), clv_max=rr[:, 2].max())
    # mayor volumen (umbral más bajo) para comparar con el calendario del tweet
    for q in [0.5, 0.7]:
        th = float(np.quantile(np.abs(mdl(0).fit(tr_in[TO], tr_in.mv_total).predict(va_in[TO])), q))
        tt = T.copy(); tt["pred"] = m.predict(T[TO]); tt = tt[tt.pred.abs() >= th]; tt["side"] = np.sign(tt.pred).astype(int)
        s[f"volumen_q{q}"] = summarize(settle(tt, "total"), sorted(T.date.unique()))
    res[tn] = s
B = pd.concat(bets_all); B[["test", "date", "home_team", "away_team", "open_total", "close_total", "pts", "pred", "side", "win", "push", "pnl", "clv"]].to_csv(f"{OUT}/apuestas_regla_final.csv", index=False)
# importancia
res["importancia"] = dict(sorted(zip(TO, m.feature_importances_.tolist()), key=lambda x: -x[1]))
# ---- tweet bajo edge cero ----
n = 193; rng = np.random.default_rng(1)
sim = rng.binomial(n, 0.5, 200000); roi = (sim*0.91 - (n-sim))/n
res["tweet"] = dict(
    roi_edge0_cuota191=dict(media=-4.5, se=round(100*0.955/np.sqrt(n), 2), z=round((0.1839+0.045)/(0.955/np.sqrt(n)), 2),
                            p_sim=float((roi >= 0.1839).mean())),
    cuota_media_implicita=round(1.1839/0.68, 3),
    acierto68_si_cuota174_z=round((0.68-0.55)/np.sqrt(0.55*0.45/n), 2),
    p_clv90_si_clv_base_50=float(stats.binom.sf(int(0.9*n)-1, n, 0.5)))
json.dump(res, open(f"{OUT}/resultados_regla_final.json", "w"), indent=1, ensure_ascii=False, default=float)
print(json.dumps(res, indent=1, ensure_ascii=False, default=float))
