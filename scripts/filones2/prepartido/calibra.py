"""Pinnacle sin margen re-calibrado con temporadas anteriores (logística por selección H/D/A, opcional efecto liga x selección),
luego valor = cuota B365/WH x p_calibrada - 1. Variante de base Bet365 sin margen (sirve sin Pinnacle).
Uso: python3 -I calibra.py apuestas.pkl datos.pkl salida.json
"""
import sys, os, json
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wf import walk_forward, imprime
from modelos_util import fit_logit

A = pd.read_pickle(sys.argv[1]); X = pd.read_pickle(sys.argv[2]).set_index("mid")
A = A[(A.momento == "ape") & (A.mercado.isin(["1X2", "OU25"]))].copy()
lg = lambda p: np.log(p / (1 - p))
res = {}
for base in ("PS", "B365"):
    for liga_fx in (False, True):
        for mercado in ("1X2", "OU25"):
            C = A[A.mercado == mercado].copy()
            if base == "B365":
                cols = {"1X2": ["BH", "BD", "BA"], "OU25": ["BO", "BU"]}[mercado]
                inv = 1 / X[cols]; fr = inv.div(inv.sum(axis=1), axis=0); fr.columns = {"1X2": list("HDA"), "OU25": list("OU")}[mercado]
                st = fr.stack(); st.index.names = ["mid", "sel"]
                C = C.drop(columns=["p"]).join(st.rename("p"), on=["mid", "sel"])
            C = C[np.isfinite(C.p) & (C.p > 0.02) & (C.p < 0.98)]
            sels = sorted(C.sel.unique()); ligas = sorted(C.liga.unique())
            cols = []
            for s in sels:
                C[f"i_{s}"] = (C.sel == s).astype(float); C[f"l_{s}"] = C[f"i_{s}"] * lg(C.p); cols += [f"i_{s}", f"l_{s}"]
            if liga_fx:
                for l in ligas:
                    for s in sels:
                        C[f"fx_{l}_{s}"] = ((C.liga == l) & (C.sel == s)).astype(float); cols.append(f"fx_{l}_{s}")
            M = C[cols].values; C["pc"] = np.nan
            for T in sorted(C.temp.unique())[1:]:
                tr, te = (C.temp < T).values, (C.temp == T).values
                # penalización: casi nula en los coeficientes de calibración, fuerte en efectos de liga
                pen = np.array([0.0 if not c.startswith("fx_") else 200.0 for c in cols])
                w = fit_logit(M[tr], C.win.values[tr], pen=pen)
                C.loc[te, "pc"] = 1 / (1 + np.exp(-(M[te] @ w)))
            C = C[C.pc.notna()]; C["edge"] = C.cuota * C.pc - 1
            g = {f"edgeCal>={u} cuota<={cm}": (lambda u, cm: (lambda d: (d.edge >= u) & (d.cuota <= cm)))(u, cm)
                 for u in (0.0, 0.01, 0.02, 0.03, 0.05, 0.08) for cm in (2.5, 4, 10)}
            r, S = walk_forward(C, g, f"Calibrado {mercado} base {base} efectoLiga={liga_fx}", test=[2122, 2223, 2324, 2425, 2526, 2627])
            imprime(r); res[r["nombre"]] = r
            if mercado == "1X2" and base == "B365" and liga_fx:
                S.to_pickle(os.path.join(os.path.dirname(sys.argv[3]), "sel_calibrado_1x2_b365_liga.pkl"))
json.dump(res, open(sys.argv[3], "w"), ensure_ascii=False, indent=1, default=str)
