"""Familias de reglas de VALOR (cuota Bet365/WH vs Pinnacle sin margen), re-seleccionadas a ciegas por temporada.
Uso: python3 -I familias_valor.py apuestas.pkl salida.json
"""
import sys, json, sys, os
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wf import walk_forward, imprime

A = pd.read_pickle(sys.argv[1])
A = A[A.cuota <= 15].copy()
A["fracT"] = np.fmax(A.h_nj, A.a_nj) / np.fmax(A.h_ntot, A.a_ntot)
U = [0.0, 0.01, 0.02, 0.03, 0.04, 0.05, 0.07, 0.10]
res = {}

def fam(nombre, C, extra=None, U=U, cmax=(2.5, 4, 10, 15), test=None):
    g = {}
    for u in U:
        for cm in cmax:
            g[f"edge>={u:.2f} cuota<={cm}"] = (lambda u, cm: (lambda d: (d.edge >= u) & (d.cuota <= cm)))(u, cm)
    if extra:
        g = {f"{k} & {ek}": (lambda f1, f2: (lambda d: f1(d) & f2(d)))(f, ef) for k, f in g.items() for ek, ef in extra.items()}
    kw = {} if test is None else dict(test=test)
    r, S = walk_forward(C, g, nombre, **kw)
    imprime(r); res[nombre] = r
    return S

M = lambda m, mo: A[(A.mercado == m) & (A.momento == mo)]
# --- reproducción de lo que ya hay (control) ---
fam("1X2 apertura B365/WH vs Pinnacle apertura (control)", M("1X2", "ape"))
fam("1X2 cierre B365/WH vs Pinnacle cierre", M("1X2", "cie"))
fam("OU2.5 apertura B365 vs Pinnacle apertura", M("OU25", "ape"))
fam("OU2.5 cierre B365 vs Pinnacle cierre", M("OU25", "cie"))
fam("AH apertura B365 vs Pinnacle apertura", M("AH", "ape"))
fam("AH cierre B365 vs Pinnacle cierre", M("AH", "cie"))
fam("[FUGA] 1X2 apertura vs Pinnacle cierre", M("1X2", "ape_vsC"))
fam("[FUGA] OU2.5 apertura vs Pinnacle cierre", M("OU25", "ape_vsC"))
fam("[FUGA] AH apertura vs Pinnacle cierre", M("AH", "ape_vsC"))
# --- todos los mercados a la vez (apertura) ---
fam("1X2+OU+AH apertura vs Pinnacle apertura", A[A.momento == "ape"])
# --- movimiento de línea: al cierre, Pinnacle acortó la selección (mov>m) y Bet365 sigue pagando por encima ---
mv = {f"mov>={m}": (lambda m: (lambda d: d.mov >= m))(m) for m in (0.0, 0.03, 0.06, 0.10, 0.15)}
mv |= {f"mov<=-{m}": (lambda m: (lambda d: d.mov <= -m))(m) for m in (0.03, 0.06, 0.10)}
fam("1X2 cierre + movimiento Pinnacle (Bet365 tarda)", M("1X2", "cie"), mv, U=[0.0, 0.01, 0.02, 0.03, 0.05])
fam("OU2.5 cierre + movimiento Pinnacle", M("OU25", "cie"), mv, U=[-0.01, 0.0, 0.01, 0.02, 0.03])
# --- contexto sobre el valor 1X2 de apertura ---
ctx = {"todo": lambda d: d.edge > -9,
       "tras parón (ambos >=12 días)": lambda d: (d.h_descanso >= 12) & (d.a_descanso >= 12),
       "entre semana (mar-jue)": lambda d: d.dow.isin([1, 2, 3]),
       "fin de semana": lambda d: d.dow.isin([4, 5, 6, 0]),
       "último 20% temporada": lambda d: d.fracT >= 0.8,
       "primer 20% temporada": lambda d: d.fracT <= 0.2,
       "solo local": lambda d: d.sel == "H", "solo empate": lambda d: d.sel == "D", "solo visitante": lambda d: d.sel == "A"}
fam("1X2 apertura valor + contexto", M("1X2", "ape"), ctx, U=[0.0, 0.02, 0.03, 0.05], cmax=(4, 10))
# --- empates por liga: liga elegida con temporadas anteriores (ROI>0 y >=60 apuestas en entreno) ---
def empates_liga(C, U=(0.0, 0.01, 0.02, 0.03, 0.05)):
    C = C[C.sel == "D"]
    g = {}
    for u in U:
        def mk(u):
            def f(d):
                return (d.edge >= u)
            return f
        g[f"empate edge>={u}"] = mk(u)
    # selección de ligas dentro del walk-forward: se implementa a mano
    from wf import resumen, una_apuesta_por_partido, z
    info, rows = [], []
    for T in sorted(C.temp.unique())[1:]:
        tr, te = C[C.temp < T], C[C.temp == T]
        best = None
        for u in U:
            s = tr[tr.edge >= u]
            ligas = [l for l, v in s.groupby("liga").profit.agg(["size", "mean"]).iterrows() if v["size"] >= 60 and v["mean"] > 0]
            ss = s[s.liga.isin(ligas)]
            zz = z(ss.profit.values) if len(ss) else -np.inf
            if best is None or zz > best[0]: best = (zz, u, ligas)
        if best[0] <= 0: info.append(dict(temp=int(T), regla=None, n=0, beneficio=0)); continue
        s = te[(te.edge >= best[1]) & te.liga.isin(best[2])]
        rows.append(s); info.append(dict(temp=int(T), regla=f"edge>={best[1]} ligas={best[2]}", n=len(s), beneficio=round(100 * s.profit.sum()), roi=round(100 * s.profit.mean(), 2) if len(s) else None))
    r, S = resumen(pd.concat(rows), "Empates por liga (apertura, ligas elegidas a ciegas)", info)
    imprime(r); res[r["nombre"]] = r
empates_liga(M("1X2", "ape"))
# empates sin Pinnacle: apostar empate Bet365 en ligas elegidas a ciegas con cuota en rango
json.dump(res, open(sys.argv[2], "w"), ensure_ascii=False, indent=1, default=str)
