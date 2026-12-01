"""Walk-forward por temporada (ventanas jul->jun): entrena con todo lo anterior, prueba en la temporada siguiente.
Compara mercado recalibrado vs mercado + forma de temporada ACTUAL / ANTERIOR / RECIENTE / TODA, por objetivo,
y separa la mejora en inicio (fase<0.3) y resto. ROI por temporada de reglas fijas a priori:
  valor (B365 cierre * prob justa Pinnacle/Betfair - 1 >= 0) con y sin filtro de forma (d>0); autónoma EV_forma>=5%.
Uso: python3 temporadas.py datos.pkl salida.json"""
import sys, json, warnings
import numpy as np, pandas as pd, lightgbm as lgb
from sklearn.linear_model import LogisticRegression
from comun import *
warnings.filterwarnings("ignore")
D = cargar(sys.argv[1]); OUT = sys.argv[2]
D = D[~D.warm & D.pH.notna() & D.l_mj.notna()].copy()
cols = D.columns
G = {}
G["actual"] = [c for c in cols if c.startswith(("l_tem", "v_tem", "d_tem", "l_temsede", "v_temsede")) or c in ("l_mj", "v_mj", "jornada", "fase")
               or any(c == f"{s}_{k}" for s in "lv" for k in ("pos", "gap_lider", "gap_europa", "gap_desc", "rest", "lucha_titulo", "lucha_desc", "sin_objetivo")) or c == "d_pos"]
G["anterior"] = [c for c in cols if c.startswith(("l_prev", "v_prev", "d_prev")) or c in ("l_ascendido", "v_ascendido", "l_descendido", "v_descendido")] + ["fase"]
G["reciente"] = [c for c in cols if c.startswith(("l_r3", "v_r3", "l_r5", "v_r5", "l_r10", "v_r10", "l_ew", "v_ew", "l_sede5", "v_sede5", "l_st_", "v_st_", "d_r5"))
                 or c in ("l_tend_gd", "v_tend_gd", "l_elo", "v_elo", "d_elo")]
G["toda_forma"] = sorted(set(G["actual"] + G["anterior"] + G["reciente"] + [c for c in cols if c.startswith("h2h")] +
                             [c for c in cols if c.endswith(("_desc", "_c14", "_c30")) and c[:2] in ("l_", "v_")]))
def mkt(df, y):
    return {"yH": logit(df.pH.values), "yD": logit(df.pD.values), "yA": logit(df.pA.values), "yO": logit(df.pO.values), "y1": np.log(df.lamT.values)}[y]
def xb(d, y): z = mkt(d, y); return np.c_[z] if y != "y1" else np.c_[z, np.exp(z)]
res = {}; PREDS = []
for S in (2021, 2022, 2023, 2024, 2025):
    a, b = f"{S}-07-01", f"{S+1}-07-01" if S < 2025 else "2026-12-01"
    rs = {}
    for y in ("yH", "yD", "yA", "yO", "y1"):
        d = D[D.pO.notna() & D.y1.notna()] if y in ("yO", "y1") else D
        trall = d[d.fecha < a]; te = d[(d.fecha >= a) & (d.fecha < b)]
        cut = pd.Timestamp(a) - pd.Timedelta(days=365)
        tr, ca = trall[trall.fecha < cut], trall[trall.fecha >= cut]
        if len(tr) < 3000: continue
        lr = LogisticRegression(C=1e6, max_iter=1000).fit(xb(trall, y), trall[y])
        pb = lr.predict_proba(xb(te, y))[:, 1]
        lr2 = LogisticRegression(C=1e6, max_iter=1000).fit(xb(tr, y), tr[y])
        itr, ica = logit(lr2.predict_proba(xb(tr, y))[:, 1]), logit(lr2.predict_proba(xb(ca, y))[:, 1])
        ite = logit(lr2.predict_proba(xb(te, y))[:, 1])
        lb = ll(pb, te[y].values); r = {"n": len(te)}
        early = (te.fase < 0.3).values
        for g in ("actual", "anterior", "reciente", "toda_forma"):
            f = G[g]
            m = lgb.LGBMClassifier(n_estimators=800, learning_rate=0.03, num_leaves=15, min_child_samples=400, subsample=0.8, subsample_freq=1,
                                   colsample_bytree=0.5, reg_lambda=5, verbose=-1, n_jobs=4)
            m.fit(tr[f], tr[y], init_score=itr, eval_set=[(ca[f], ca[y])], eval_init_score=[ica], callbacks=[lgb.early_stopping(80, verbose=False)])
            p = 1 / (1 + np.exp(-(m.predict(te[f], raw_score=True) + ite)))
            dd = lb - ll(p, te[y].values)
            r[g] = dict(mejora_x1000=round(1000 * dd.mean(), 3), ee=round(1000 * dd.std() / np.sqrt(len(dd)), 3),
                        inicio_x1000=round(1000 * dd[early].mean(), 3), resto_x1000=round(1000 * dd[~early].mean(), 3), arboles=m.best_iteration_)
            if g == "toda_forma":
                te = te.assign(pf=p, pb=pb)
                PREDS.append(te[["fecha", "div"]].assign(y=y, S=S, pf=p, pb=pb, real=te[y].values))
                # apuestas con reglas fijas
                o, fcol, yy, sg = {"yH": ("oH", "fH", "yH", 1), "yD": ("oD", "fD", "yD", 1), "yA": ("oA", "fA", "yA", 1), "yO": ("oO", "fO", "yO", 1), "y1": (None, None, None, 0)}[y]
                if o:
                    # ¿la forma explica lo que el cierre justo (Pinnacle/Betfair sin margen) no explica?
                    ok = te[fcol].notna()
                    resid = (te[yy] - te[fcol])[ok]; dd_ = (te.pf - te.pb)[ok]
                    up = resid[dd_ > 0]; dn = resid[dd_ <= 0]
                    r["resid_vs_justo"] = dict(n=int(ok.sum()), exceso_apoya_pp=round(100 * up.mean(), 2), exceso_contradice_pp=round(100 * dn.mean(), 2),
                                               dif_pp=round(100 * (up.mean() - dn.mean()), 2), ee_pp=round(100 * np.sqrt(up.var() / len(up) + dn.var() / len(dn)), 2))
                    v = te[(te[o] * te[fcol] - 1 >= 0)]
                    r["valor"] = roi_tab(v, yy, o); r["valor&forma_apoya"] = roi_tab(v[v.pf > v.pb], yy, o)
                    r["valor&forma_contradice"] = roi_tab(v[v.pf <= v.pb], yy, o)
                    r["autonoma_EV>=5%"] = roi_tab(te[te.pf * te[o] - 1 >= 0.05], yy, o)
                    if y == "yO":
                        vu = te[(te.oU * (1 - te.fO) - 1 >= 0)]
                        r["U_valor"] = roi_tab(vu, "yU", "oU"); r["U_valor&forma_apoya"] = roi_tab(vu[vu.pf < vu.pb], "yU", "oU")
                        r["U_autonoma_EV>=5%"] = roi_tab(te[(1 - te.pf) * te.oU - 1 >= 0.05], "yU", "oU")
        rs[y] = r
        print(S, y, json.dumps(r, ensure_ascii=False), flush=True)
    res[f"{S}-{S+1}"] = rs
    json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1, default=str)
    pd.concat(PREDS).to_pickle(OUT.replace(".json", "_pred.pkl"))
