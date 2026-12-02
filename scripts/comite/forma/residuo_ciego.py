"""Prueba ciega directa: ¿la señal de forma (modelo toda_forma - mercado) predice el residuo resultado - prob. justa de cierre
(Pinnacle o Betfair sin margen)? Y desglose de las reglas 'valor + forma apoya' en la prueba ciega.
Uso: python3 residuo_ciego.py datos.pkl res_modelos_pred.pkl"""
import sys, numpy as np, pandas as pd
from comun import *
D = cargar(sys.argv[1]); P = pd.read_pickle(sys.argv[2])
D = D.join(P[[c for c in P.columns if c.startswith(("pf_", "pb_"))]], how="inner")
T = D[D.periodo == "test"]
for nom, y, f, yy, sg in (("local", "yH", "fH", "yH", 1), ("empate", "yD", "fD", "yD", 1), ("visitante", "yA", "fA", "yA", 1), ("over", "yO", "fO", "yO", 1)):
    d = T[f"pf_{yy}"] - T[f"pb_{yy}"]; ok = T[f].notna() & d.notna()
    r = (T[y] - T[f])[ok]; d = d[ok]
    beta = np.polyfit(d, r, 1)[0]
    q = pd.qcut(d, 5, labels=False, duplicates="drop")
    print(f"{nom}: n={ok.sum()} exceso por quintil de señal (pp):", (100 * r.groupby(q).mean()).round(2).tolist(),
          "| corr=%.4f  z=%.2f" % (np.corrcoef(d, r)[0, 1], np.corrcoef(d, r)[0, 1] * np.sqrt(ok.sum())))
# desglose
for nom, y, o, f, yy in (("empate", "yD", "oD", "fD", "yD"), ("over", "yO", "oO", "fO", "yO")):
    v = T[(T[o] * T[f] - 1 >= 0)]
    v = v.assign(ap=(v[f"pf_{yy}"] > v[f"pb_{yy}"]), src=np.where(v.fecha < "2026-07-01", "2025-26", "2026-27"), liga=np.where(v.main, "europa22", "otras16"))
    for g in ("src", "liga"):
        for k, s in v.groupby(g):
            print(nom, g, k, "apoya", roi_tab(s[s.ap], y, o), "| contradice", roi_tab(s[~s.ap], y, o))
