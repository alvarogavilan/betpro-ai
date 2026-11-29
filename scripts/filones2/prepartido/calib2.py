"""Detalle del candidato 'Pinnacle re-calibrado': apertura y cierre, por temporada, por tramo de cuota y selección.
Uso: python3 -I calib2.py apuestas.pkl salida_dir"""
import sys, os, json, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wf import walk_forward, imprime
from modelos_util import fit_logit
A = pd.read_pickle(sys.argv[1]); OUT = sys.argv[2]
lg = lambda p: np.log(p / (1 - p))
res = {}
for mo in ("ape", "cie"):
    C = A[(A.mercado == "1X2") & (A.momento == mo)].copy()
    C = C[np.isfinite(C.p) & (C.p > 0.02) & (C.p < 0.98)]
    cols = []
    for s in "HDA":
        C[f"i_{s}"] = (C.sel == s).astype(float); C[f"l_{s}"] = C[f"i_{s}"] * lg(C.p); cols += [f"i_{s}", f"l_{s}"]
    M = C[cols].values; C["pc"] = np.nan; W = {}
    for T in sorted(C.temp.unique())[1:]:
        tr, te = (C.temp < T).values, (C.temp == T).values
        w = fit_logit(M[tr], C.win.values[tr]); W[int(T)] = w.round(3).tolist()
        C.loc[te, "pc"] = 1 / (1 + np.exp(-(M[te] @ w)))
    print(mo, "coeficientes (intercepto, pendiente) H,D,A por temporada:", W)
    C = C[C.pc.notna()]; C["edge"] = C.cuota * C.pc - 1
    g = {f"edgeCal>={u} cuota<={cm}": (lambda u, cm: (lambda d: (d.edge >= u) & (d.cuota <= cm)))(u, cm)
         for u in (0.0, 0.01, 0.02, 0.03, 0.05, 0.08) for cm in (2.5, 4, 10)}
    r, S = walk_forward(C, g, f"Pinnacle re-calibrado 1X2 {mo}", test=[2122, 2223, 2324, 2425, 2526])
    imprime(r); res[r["nombre"]] = r
    S["tramo"] = pd.cut(S.cuota, [1, 1.6, 2.2, 3, 4, 10])
    print(S.groupby(["sel"]).profit.agg(["size", "mean"]).round(3).T)
    print(S.groupby("tramo", observed=True).profit.agg(["size", "mean"]).round(3).T)
    print("casa", S.groupby("casa").profit.agg(["size", "mean"]).round(3).T)
    # ¿cuántas de estas apuestas también las haría el filón actual (edge Pinnacle >= 3 %)?
    print("solapamiento con filón actual (edge PS >=3%):", round((S.cuota * S.p - 1 >= 0.03).mean(), 3), " edge PS medio", round((S.cuota * S.p - 1).mean(), 4))
    m = S.groupby(S.fecha.dt.to_period("M")).profit.sum()
    print("meses verdes/rojos", (m > 0).sum(), (m < 0).sum(), "peor mes", round(100 * m.min()), "racha máx. pérdida acumulada (€)", round(100 * (S.profit.cumsum().cummax() - S.profit.cumsum()).max()))
    S.drop(columns=[c for c in S.columns if c.startswith(("i_", "l_", "h_", "a_"))]).to_pickle(os.path.join(OUT, f"sel_recal_{mo}.pkl"))
json.dump(res, open(os.path.join(OUT, "res_recal.json"), "w"), ensure_ascii=False, indent=1, default=str)
