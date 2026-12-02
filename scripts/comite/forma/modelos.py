"""A) Log-loss: mercado recalibrado vs mercado + grupos de forma (LightGBM que parte del logit del mercado, init_score).
B) Forma como FILTRO de apuestas de valor (Bet365 cierre vs Pinnacle/Betfair cierre sin margen).
C) Forma como selección autónoma a cuota Bet365 cierre.
Ajuste <= 2024-06-30, selección 2024-07..2025-06, prueba ciega 2025-07..2026-11.
Uso: python3 modelos.py datos.pkl salida.json"""
import sys, json, warnings
import numpy as np, pandas as pd, lightgbm as lgb
from sklearn.linear_model import LogisticRegression
from comun import *
warnings.filterwarnings("ignore")
D = cargar(sys.argv[1]); OUT = sys.argv[2]
D = D[~D.warm & D.pH.notna()].copy()

cols = D.columns
G = {}
G["actual"] = [c for c in cols if c.startswith(("l_tem", "v_tem", "d_tem", "l_temsede", "v_temsede")) or c in ("l_mj", "v_mj", "jornada", "fase")
               or any(c == f"{s}_{k}" for s in "lv" for k in ("pos", "gap_lider", "gap_europa", "gap_desc", "rest", "lucha_titulo", "lucha_desc", "sin_objetivo")) or c == "d_pos"]
G["anterior"] = [c for c in cols if c.startswith(("l_prev", "v_prev", "d_prev")) or c in ("l_ascendido", "v_ascendido", "l_descendido", "v_descendido")]
G["reciente"] = [c for c in cols if c.startswith(("l_r3", "v_r3", "l_r5", "v_r5", "l_r10", "v_r10", "l_ew", "v_ew", "l_sede5", "v_sede5", "l_st_", "v_st_", "d_r5"))
                 or c in ("l_tend_gd", "v_tend_gd", "l_elo", "v_elo", "d_elo")]
G["calendario"] = [c for c in cols if c.endswith(("_desc", "_c14", "_c30", "_rojas_ult")) and c[:2] in ("l_", "v_")] + ["d_desc", "mes"]
G["h2h"] = [c for c in cols if c.startswith("h2h")]
G["toda_forma"] = sorted(set(sum(G.values(), [])))
print({k: len(v) for k, v in G.items()})

def mkt_logit(df, y):
    if y == "yH": return logit(df.pH.values)
    if y == "yD": return logit(df.pD.values)
    if y == "yA": return logit(df.pA.values)
    if y == "yO": return logit(df.pO.values)
    if y == "y1": return np.log(df.lamT.values)

def fit_predict(tr, ca, te, y, feats, seed=0):
    # recalibración logística del mercado (base)
    xb = lambda d: np.c_[mkt_logit(d, y)] if y != "y1" else np.c_[mkt_logit(d, y), np.exp(mkt_logit(d, y))]
    lr = LogisticRegression(C=1e6, max_iter=1000).fit(xb(tr), tr[y])
    base = {k: lr.predict_proba(xb(d))[:, 1] for k, d in (("tr", tr), ("ca", ca), ("te", te))}
    if not feats: return base, base
    init = {k: logit(v) for k, v in base.items()}
    m = lgb.LGBMClassifier(n_estimators=1500, learning_rate=0.02, num_leaves=15, min_child_samples=400, subsample=0.8, subsample_freq=1,
                           colsample_bytree=0.5, reg_lambda=5, verbose=-1, random_state=seed, n_jobs=4)
    m.fit(tr[feats], tr[y], init_score=init["tr"], eval_set=[(ca[feats], ca[y])], eval_init_score=[init["ca"]],
          callbacks=[lgb.early_stopping(100, verbose=False)])
    pr = {}
    for k, d in (("ca", ca), ("te", te)):
        raw = m.predict(d[feats], raw_score=True) + init[k]; pr[k] = 1 / (1 + np.exp(-raw))
    pr["iters"] = m.best_iteration_
    pr["imp"] = pd.Series(m.booster_.feature_importance("gain"), index=feats).sort_values(ascending=False).head(12).round(0).to_dict()
    return base, pr

res = {"A_logloss": {}, "B_filtro_valor": {}, "C_autonoma": {}}
TGT = {"yH": "local", "yD": "empate", "yA": "visitante", "yO": "más de 2,5", "y1": "gol 1ª parte"}
PRED = {}
for y, nom in TGT.items():
    d = D[D.pO.notna() & D.y1.notna()] if y in ("yO", "y1") else D
    d = d[d.l_mj.notna()]
    tr, ca, te = d[d.periodo == "fit"], d[d.periodo == "sel"], d[d.periodo == "test"]
    out = {"n_fit": len(tr), "n_sel": len(ca), "n_test": len(te)}
    for gname in ["solo_mercado", "mercado+liga", "actual", "anterior", "reciente", "calendario", "h2h", "toda_forma", "toda_forma+liga"]:
        feats = [] if gname == "solo_mercado" else ["divc"] if gname == "mercado+liga" else G["toda_forma"] + ["divc"] if gname == "toda_forma+liga" else G[gname]
        base, pr = fit_predict(tr, ca, te, y, feats)
        lb = ll(base["te"], te[y].values); lf = ll(pr["te"], te[y].values); dd = lf - lb
        out[gname] = dict(logloss=round(float(lf.mean()), 5), mejora_vs_mercado_x1000=round(-1000 * float(dd.mean()), 3),
                          ee_x1000=round(1000 * float(dd.std() / np.sqrt(len(dd))), 3), arboles=pr.get("iters"))
        if gname == "toda_forma": out["top_variables"] = pr["imp"]
        if gname in ("solo_mercado", "toda_forma"):
            PRED[(y, gname)] = (ca.index, pr["ca"], te.index, pr["te"])
        print(nom, gname, out[gname], flush=True)
    res["A_logloss"][nom] = out
json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1, default=str)

# ---------- B/C: apuestas ----------
def col_pred(y, g):
    s = pd.Series(np.nan, index=D.index)
    ci, pc, ti, pt = PRED[(y, g)]; s[ci] = pc; s[ti] = pt; return s
for y in TGT:
    D[f"pf_{y}"] = col_pred(y, "toda_forma"); D[f"pb_{y}"] = col_pred(y, "solo_mercado")
SEL = {"local": ("yH", "oH", "fH", 1), "empate": ("yD", "oD", "fD", 1), "visitante": ("yA", "oA", "fA", 1),
       "más de 2,5": ("yO", "oO", "fO", 1), "menos de 2,5": ("yU", "oU", "fO", -1)}
for nom, (y, o, f, sg) in SEL.items():
    yy = "yO" if y == "yU" else y
    fair = D[f] if sg == 1 else 1 - D[f]
    d = (D[f"pf_{yy}"] - D[f"pb_{yy}"]) * sg          # cuánto sube la forma la prob. de esta apuesta
    pform = D[f"pf_{yy}"] if sg == 1 else 1 - D[f"pf_{yy}"]
    edge = D[o] * fair - 1
    out = {}
    for per in ("sel", "test"):
        P = D[(D.periodo == per) & D[o].notna()]
        e, dd = edge[P.index], d[P.index]
        r = {}
        for thr in (0.0, 0.03):
            v = P[e >= thr]
            r[f"valor>={thr}"] = roi_tab(v, y, o)
            r[f"valor>={thr} & forma apoya"] = roi_tab(v[dd[v.index] > 0], y, o)
            r[f"valor>={thr} & forma contradice"] = roi_tab(v[dd[v.index] <= 0], y, o)
            r[f"valor>={thr} & forma apoya fuerte (d>=1pp)"] = roi_tab(v[dd[v.index] >= 0.01], y, o)
        out[per] = r
    res["B_filtro_valor"][nom] = out
    # C: autónoma
    out = {}
    for per in ("sel", "test"):
        P = D[(D.periodo == per) & D[o].notna() & pform.notna()]
        ev = pform[P.index] * P[o] - 1
        evb = (D[f"pb_{yy}"] if sg == 1 else 1 - D[f"pb_{yy}"])[P.index] * P[o] - 1
        r = {}
        for m in (0.0, 0.03, 0.06, 0.10):
            r[f"forma EV>={m}"] = roi_tab(P[ev >= m], y, o)
            r[f"control mercado EV>={m}"] = roi_tab(P[evb >= m], y, o)
        out[per] = r
    res["C_autonoma"][nom] = out
    print(nom, json.dumps(res["B_filtro_valor"][nom]["test"], ensure_ascii=False))
    print(nom, json.dumps(res["C_autonoma"][nom], ensure_ascii=False))
D[["fecha", "div", "l", "v"] + [c for c in D.columns if c.startswith(("pf_", "pb_"))]].dropna(subset=["pf_yH"]).to_pickle(OUT.replace(".json", "_pred.pkl"))
json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1, default=str)
