"""¿Y las apuestas al revés? «No habrá más goles antes del descanso» (under) en cada situación (minuto, goles), con los mismos
datos (245 ligas, minuto a minuto), el mismo método y los mismos tres supuestos de cuota de la casa que primera_parte.py.
Elegir en 2022-2024 · validar ene-jun 2025 · prueba a ciegas jul 2025-nov 2026. Uso: python3 -I unders_1t.py <fc.json>"""
import json, math, sys, itertools, numpy as np, pandas as pd
src = open(__file__.rsplit('/', 1)[0] + "/primera_parte.py").read().split("celdas = []")[0]
exec(src)
for s in ("liga", "opt", "dura"):
    pc = 1 / (D[f"cuota_{s}"] * 1.06)                     # prob. del «más goles» según la casa (antes de margen)
    D[f"qu_{s}"] = 1 / ((1 - pc).clip(.02, .98) * 1.06)   # cuota del under con el mismo margen
    D[f"pu_{s}"] = np.where(D.y == 0, D[f"qu_{s}"] - 1, -1.0)
    D[f"vu_{s}"] = (1 - D.p_met) * D[f"qu_{s}"] - 1
def ev(x, s):
    return dict(n=len(x), roi=round(100 * x[f"pu_{s}"].mean(), 2) if len(x) else None, acierto=round(100 * (1 - x.y.mean()), 1) if len(x) else None)
G = {k: v for k, v in D.groupby(["m", "g"])}
R = {}
for s in ("liga", "opt", "dura"):
    out = []
    for m, g, pmax, vmin in itertools.product(MINS, [0, 1, 2, 3], [.2, .3, .4, .5, .6, .8], [-1, 0, .03, .06, .10]):
        X = G.get((m, g))
        if X is None: continue
        X = X[(X.p_met <= pmax) & (X[f"vu_{s}"] >= vmin)]
        tr = X[X.fase == "train"]
        if len(tr) < 80: continue
        out.append(dict(m=m, g=g, pmax=pmax, v=vmin, train=ev(tr, s), valid=ev(X[X.fase == "valid"], s), test=ev(X[X.fase == "test"], s)))
    sel = [o for o in out if o["train"]["roi"] > 0 and (o["valid"]["roi"] or -1) > 0 and o["valid"]["n"] >= 25]
    sel.sort(key=lambda o: -(o["train"]["roi"] * math.sqrt(o["train"]["n"]) + o["valid"]["roi"] * math.sqrt(o["valid"]["n"])))
    tp = [o["test"]["roi"] for o in sel if o["test"]["n"] >= 30]
    R[s] = dict(celdas=len(out), pasan=len(sel), ciego_positivas=sum(x > 0 for x in tp), ciego_roi_medio=round(float(np.mean(tp)), 2) if tp else None, top=sel[:10])
    print(f"\n== casa «{s}»: {len(out)} reglas de under · pasan entrenar+validar {len(sel)} · a ciegas positivas {R[s]['ciego_positivas']}/{len(tp)} · ROI medio a ciegas {R[s]['ciego_roi_medio']}")
    for o in sel[:8]: print(f"   min {o['m']} con {o['g']} goles, p≤{o['pmax']} valor≥{o['v']}: entrenar {o['train']} validar {o['valid']} → CIEGO {o['test']}")
# situaciones: % de 1ª partes que terminan SIN más goles
sit = D.groupby(["m", "g"]).agg(n=("y", "size"), sin_mas=("y", lambda x: 1 - x.mean())).reset_index()
print("\n% de veces que NO hay más goles antes del descanso (y cuota justa):")
for r in sit.itertuples():
    if r.g <= 2 and r.m in (10, 18, 25, 30): print(f"   min {r.m} con {r.g} goles: {100 * r.sin_mas:.1f} % (cuota justa {1 / r.sin_mas:.2f}) n={r.n}")
json.dump(R, open(__file__.replace(".py", ".json"), "w"), ensure_ascii=False, indent=1, default=str)
