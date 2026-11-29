"""Robustez del sesgo de empate: empate con cuota B365/WH vs Pinnacle sin margen, reglas fijas por temporada (descriptivo, en muestra).
Uso: python3 -I empates.py apuestas.pkl"""
import sys, numpy as np, pandas as pd
A = pd.read_pickle(sys.argv[1])
for mo in ("ape", "cie"):
    D = A[(A.mercado == "1X2") & (A.sel == "D") & (A.momento == mo) & A.edge.notna()]
    for u in (-0.01, 0.0, 0.01, 0.02):
        for c in (3.4, 4.0):
            s = D[(D.edge >= u) & (D.cuota <= c)]
            t = s.groupby("temp").profit.agg(["size", "mean"])
            print(mo, f"edge>={u} cuota<={c}", len(s), round(100 * s.profit.mean(), 2), " ".join(f"{k}:{int(v['size'])}/{100*v['mean']:+.1f}" for k, v in t.iterrows()))
# sólo Bet365 (sin WH)
D = A[(A.mercado == "1X2") & (A.sel == "D") & (A.momento == "ape") & A.pref.notna()].copy()
D["eB"] = D.cuotaB * D.pref - 1; D["pB"] = np.where(D.win == 1, D.cuotaB - 1, -1)
s = D[(D.eB >= 0) & (D.cuotaB <= 4)]
print("solo Bet365 edge>=0 cuota<=4", len(s), round(100 * s.pB.mean(), 2), s.groupby("temp").pB.mean().mul(100).round(1).to_dict())
