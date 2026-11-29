"""Apuestas 'planas' situacionales (sin mirar Pinnacle): selección x contexto x rango de cuota, elegido a ciegas.
También empate Bet365 en ligas elegidas a ciegas y la regla fija de control (valor >=3 %, cuota<=10).
Uso: python3 -I situacion.py apuestas.pkl salida.json
"""
import sys, os, json
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wf import walk_forward, imprime, resumen, z

A = pd.read_pickle(sys.argv[1])
A = A[A.momento == "ape"].copy()
A["fracT"] = np.fmax(A.h_nj, A.a_nj) / np.fmax(A.h_ntot, A.a_ntot)
A["msel"] = A.mercado + "-" + A.sel
res = {}
# ---- control: regla fija del filón actual ----
for u in (0.03,):
    s = A[(A.mercado == "1X2") & (A.edge >= u) & (A.cuota <= 10)].sort_values("edge", ascending=False).drop_duplicates("mid")
    info = [dict(temp=int(t), n=len(g), beneficio=round(100 * g.profit.sum()), roi=round(100 * g.profit.mean(), 2)) for t, g in s.groupby("temp")]
    r, _ = resumen(s[s.temp >= 2021], "CONTROL regla fija 1X2 apertura edge>=3% cuota<=10 (22 ligas)", [i for i in info if i["temp"] >= 2021]); imprime(r); res[r["nombre"]] = r
ctx = {"todo": lambda d: d.cuota > 0,
       "parón": lambda d: (d.h_descanso >= 12) & (d.a_descanso >= 12),
       "local descansado/visit cansado": lambda d: (d.h_descanso >= 6) & (d.a_descanso <= 4),
       "visit descansado/local cansado": lambda d: (d.a_descanso >= 6) & (d.h_descanso <= 4),
       "entre semana": lambda d: d.dow.isin([1, 2, 3]),
       "fin temporada": lambda d: d.fracT >= 0.85,
       "inicio temporada": lambda d: d.fracT <= 0.15}
rng = {"<1.8": (1, 1.8), "1.8-2.5": (1.8, 2.5), "2.5-3.6": (2.5, 3.6), "3.6-6": (3.6, 6)}
g = {}
for ms in A.msel.unique():
    for ck, cf in ctx.items():
        for rk, (lo, hi) in rng.items():
            g[f"{ms} | {ck} | cuota {rk}"] = (lambda ms, cf, lo, hi: (lambda d: (d.msel == ms) & cf(d) & (d.cuota > lo) & (d.cuota <= hi)))(ms, cf, lo, hi)
A["edge0"] = 0.0
r, S = walk_forward(A, g, "Situacional plano (sin Pinnacle) elegido a ciegas", score_col="edge0"); imprime(r); res[r["nombre"]] = r
# ---- empate plano en ligas elegidas a ciegas ----
C = A[(A.mercado == "1X2") & (A.sel == "D")]
info, rows = [], []
for T in [2021, 2122, 2223, 2324, 2425, 2526, 2627]:
    tr, te = C[C.temp < T], C[C.temp == T]
    best = None
    for lo, hi in ((2.8, 3.4), (3.0, 3.6), (3.2, 4.0), (3.4, 4.5), (2.8, 4.5)):
        s = tr[(tr.cuota > lo) & (tr.cuota <= hi)]
        st = s.groupby("liga").profit.agg(["size", "mean"])
        ligas = list(st[(st["size"] >= 100) & (st["mean"] > 0.02)].index)
        ss = s[s.liga.isin(ligas)]
        zz = z(ss.profit.values) if len(ss) else -np.inf
        if best is None or zz > best[0]: best = (zz, lo, hi, ligas)
    if best[0] <= 0: info.append(dict(temp=T, regla=None, n=0, beneficio=0)); continue
    s = te[(te.cuota > best[1]) & (te.cuota <= best[2]) & te.liga.isin(best[3])]
    rows.append(s); info.append(dict(temp=T, regla=f"{best[1]}-{best[2]} {best[3]}", n=len(s), beneficio=round(100 * s.profit.sum()), roi=round(100 * s.profit.mean(), 2) if len(s) else None))
r, _ = resumen(pd.concat(rows), "Empate plano Bet365/WH en ligas elegidas a ciegas", info); imprime(r); res[r["nombre"]] = r
json.dump(res, open(sys.argv[2], "w"), ensure_ascii=False, indent=1, default=str)
