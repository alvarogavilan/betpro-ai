"""Pinnacle desaparece de football-data en feb-2026 (y 'PP' de 2026-27 es Paddy Power). ¿Sirve Betfair Exchange (BFE) como referencia?
Prueba de transferencia: la regla se fija sin mirar los datos de BFE (umbral 3 %, como el filón actual) y se mira por temporada.
Uso: python3 -I bfe.py apuestas.pkl"""
import sys, numpy as np, pandas as pd
A = pd.read_pickle(sys.argv[1]); A = A[A.cuota <= 10]
for mer in ("1X2", "OU25"):
  for mo in ("ape_bfe", "cie_bfe", "ape"):
    s0 = A[(A.mercado == mer) & (A.momento == mo) & A.edge.notna()]
    if not len(s0): continue
    for u in (0.0, 0.02, 0.03, 0.05):
        s = s0[s0.edge >= u].sort_values("edge", ascending=False).drop_duplicates("mid")
        t = s.groupby("temp").profit.agg(["size", "mean"]); t["mean"] = (100 * t["mean"]).round(1)
        mm = s.groupby(s.fecha.dt.to_period("M")).profit.sum()
        print(mer, mo, f"edge>={u}", "n", len(s), "ROI", round(100 * s.profit.mean(), 2), "meses", (mm > 0).sum(), "/", (mm < 0).sum(), dict(zip(t.index, zip(t["size"], t["mean"]))))
# coincidencia con Pinnacle donde hay ambos
X = A[(A.mercado == "1X2") & A.momento.isin(["ape", "ape_bfe"])].pivot_table(index=["mid", "sel"], columns="momento", values="edge").dropna()
print("corr edge PS vs BFE", X.corr().iloc[0, 1].round(3), "n", len(X))
