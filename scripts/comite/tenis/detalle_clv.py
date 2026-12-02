"""Detalle de la estrategia CLV (apostar a la apertura cuando el modelo predice que la cuota va a bajar).
Uso: python3 detalle_clv.py <feat.pkl> <salida.json> <picks_test.csv>"""
import sys, json, math
import numpy as np, pandas as pd
src = open(__file__.replace("detalle_clv.py", "analisis.py")).read()
# reutiliza carga, filtros, diffs y stats de analisis.py sin ejecutar los modelos de victoria ni las reglas
head = src.split("# ============ 1. modelos")[0]
utils = src.split("# ============ utilidades de apuestas ============")[1].split("n_configs = 0")[0]
sys.argv = [sys.argv[0], sys.argv[1], sys.argv[2], sys.argv[3]]
exec(head); exec(utils)
from sklearn.linear_model import Ridge
from sklearn.preprocessing import StandardScaler
y = F.y.values
G["Lc"] = F.Lc; G["Lo"] = F.Lo; G["move"] = F.Lc - F.Lo
tr = (F.split == "train").values; va = (F.split == "valid").values; te = (F.split == "test").values
mcols = ["Lo"] + FEATS
def fit_move(mask):
    X = pd.concat([G.loc[mask, mcols], -G.loc[mask, mcols]]); yy = np.r_[G.move[mask], -G.move[mask]]
    sc = StandardScaler(with_mean=False).fit(X); r = Ridge(alpha=10, fit_intercept=False).fit(sc.transform(X), yy); return sc, r
def pr_move(scr, mask):
    sc, r = scr; X = G.loc[mask, mcols]; return 0.5 * (r.predict(sc.transform(X)) - r.predict(sc.transform(-X)))
mv = {"valid": pr_move(fit_move(tr), va), "test": pr_move(fit_move(tr | va), te)}
out = {}
for name, thr, rng in (("CLV_u0.10_todas", 0.10, None), ("CLV_u0.05_cuota2-4", 0.05, (2, 4)), ("CLV_u0.08_todas", 0.08, None)):
    out[name] = {}
    for sp, msk in (("valid", va), ("test", te)):
        X = F.loc[msk]; m = mv[sp]
        side = np.where(m > thr, 1, np.where(m < -thr, -1, 0))
        o = np.where(side > 0, 1 / X.pA_open, 1 / (1 - X.pA_open)) * .95
        if rng: side = np.where((o >= rng[0]) & (o < rng[1]), side, 0)
        r = {k: stats(bets_from_side(msk, side, k)) for k in ("open95", "fair100", "fair95", "best97")}
        out[name][sp] = {"a_apertura_x0.95": r["open95"], "mismas_al_cierre_justa": r["fair100"]["roi"],
                         "mismas_al_cierre_x0.95": r["fair95"]["roi"], "mismas_al_cierre_best_x0.97": r["best97"]["roi"]}
        if sp == "test" and name == "CLV_u0.10_todas":
            b = bets_from_side(msk, side, "open95"); Xs = X[side != 0]
            b["jugador"] = np.where(side[side != 0] > 0, Xs.nameA, Xs.nameB); b["torneo"] = Xs.tourney.values
            b["prob_apertura"] = np.where(side[side != 0] > 0, Xs.pA_open, 1 - Xs.pA_open)
            b.to_csv(sys.argv[3], index=False)
            pnl = np.where(b.win, b.odds - 1, -1)
            out[name]["test_mensual_u"] = pd.Series(pnl, index=b.t.dt.strftime("%Y-%m")).groupby(level=0).sum().round(1).to_dict()
            out[name]["test_por_cuota"] = b.assign(pnl=pnl, c=pd.cut(b.odds, [1, 1.5, 2, 3, 5, 50])).groupby("c", observed=True).agg(n=("pnl", "size"), roi=("pnl", "mean"), clv=("clv", "mean")).round(3).reset_index().astype(str).to_dict("records")
json.dump(out, open(sys.argv[2], "w"), indent=1, ensure_ascii=False, default=str)
print(json.dumps(out, indent=1, ensure_ascii=False, default=str))
