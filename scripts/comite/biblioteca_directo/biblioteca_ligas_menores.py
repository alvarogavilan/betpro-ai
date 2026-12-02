"""¿Hasta dónde llega la biblioteca SOLA en las 245 ligas de fc.json (muchas menores)? Validación hacia delante (walk-forward):
cada partido se predice sólo con partidos anteriores. No hay cuotas aquí: el resultado es la probabilidad REAL alcanzable y la
cuota justa (1/p) que habría que exigir; si Bet365 paga menos que esa cuota, no hay valor.

Biblioteca: % de partidos con gol en 1T del local en casa, del visitante fuera y de cada uno en total, con memoria que decae
(peso 0.97 por partido ≈ vida media 23 partidos) y encogimiento hacia la liga (A partidos ficticios).
Compara con la versión "ingenua" (porcentaje bruto de la temporada, sin encoger) que es lo que se ve en una app de estadísticas.
Uso: python3 biblioteca_ligas_menores.py <fc.json> <salida.json>
"""
import json, sys, math
from collections import defaultdict
import numpy as np
from sklearn.metrics import roc_auc_score
from sklearn.linear_model import LogisticRegression

FC, OUT = sys.argv[1:3]
d = json.load(open(FC)); P = sorted((p for p in d["partidos"] if p[4] is not None and p[5] is not None), key=lambda p: (p[0], p[1]))
DEC, A, DEC_L = 0.97, 10.0, 0.995


def minutos_ok(p):
    if p[8] is None: return None
    ms = [x for x in p[8].split(",") if x]
    if len(ms) != p[6] + p[7]: return None
    m = sorted(int(x.split("+")[0]) for x in ms)
    if sum(1 for x in m if x <= 45) != p[4] + p[5]: return None
    return [x for x in m if x <= 45]


rows = []
liga_st = defaultdict(lambda: [0.0, 0.0])
eq = defaultdict(lambda: [0.0, 0.0, 0])          # (equipo, 'c'/'f'/'t') -> n, k, partidos crudos
temporada = defaultdict(lambda: [0, 0])          # (equipo, temporada) -> n, k (ingenuo)
for p in P:
    L, f, h, a = p[0], p[1], p[2], p[3]
    y = 1 if p[4] + p[5] > 0 else 0
    temp = f // 10000 if f % 10000 >= 701 else f // 10000 - 1
    ln, lk = liga_st[L]
    if ln >= 50:
        lr = lk / ln
        def sh(key):
            n, k, _ = eq[key]; return (k + A * lr) / (n + A)
        hc, vf, ht, vt = sh((h, "c")), sh((a, "f")), sh((h, "t")), sh((a, "t"))
        nh, na = eq[(h, "t")][2], eq[(a, "t")][2]
        th, ta = temporada[(h, temp)], temporada[(a, temp)]
        ing = None
        if th[0] >= 5 and ta[0] >= 5: ing = 0.5 * (th[1] / th[0] + ta[1] / ta[0])
        rows.append(dict(L=L, f=f, y=y, lr=lr, hc=hc, vf=vf, ht=ht, vt=vt, nh=nh, na=na, ing=ing, m1=minutos_ok(p)))
    # actualizar (después de predecir)
    liga_st[L][0] = liga_st[L][0] * DEC_L + 1; liga_st[L][1] = liga_st[L][1] * DEC_L + y
    for key in ((h, "c"), (a, "f"), (h, "t"), (a, "t")):
        e = eq[key]; e[0] = e[0] * DEC + 1; e[1] = e[1] * DEC + y; e[2] += 1
    for t in (h, a):
        temporada[(t, temp)][0] += 1; temporada[(t, temp)][1] += y

lg = lambda x: math.log(max(min(x, .999), .001) / (1 - max(min(x, .999), .001)))
R = [r for r in rows if r["nh"] >= 10 and r["na"] >= 10]
print("partidos evaluables:", len(R))
# ajustar la combinación con 2022-24 y evaluar en 2025-26 (fuera de muestra temporal)
X = np.array([[lg(r["lr"]), lg(r["hc"]) - lg(r["lr"]), lg(r["vf"]) - lg(r["lr"]), lg(r["ht"]) - lg(r["lr"]), lg(r["vt"]) - lg(r["lr"])] for r in R])
y = np.array([r["y"] for r in R]); f = np.array([r["f"] for r in R])
tr, te = f < 20250101, f >= 20250101
mdl = LogisticRegression(max_iter=2000).fit(X[tr], y[tr]); pr = mdl.predict_proba(X)[:, 1]
pl = mdl.predict_proba(np.c_[X[:, :1], np.zeros((len(X), 4))])[:, 1]   # sólo la liga
res = dict(evaluables=len(R), test=int(te.sum()), coeficientes=[round(c, 3) for c in mdl.coef_[0]],
           auc_test=dict(solo_liga=round(roc_auc_score(y[te], X[te, 0]), 3), liga_mas_equipos=round(roc_auc_score(y[te], pr[te]), 3)))
ll = lambda yy, p: float(-(yy * np.log(p) + (1 - yy) * np.log(1 - p)).mean())
res["logloss_test"] = dict(solo_liga=round(ll(y[te], pl[te]), 4), liga_mas_equipos=round(ll(y[te], pr[te]), 4))

# calibración por tramos de probabilidad predicha (test)
cal = []
for a, b in [(0, .6), (.6, .65), (.65, .7), (.7, .75), (.75, .8), (.8, .85), (.85, 1)]:
    i = te & (pr >= a) & (pr < b)
    if i.sum() >= 30:
        cal.append(dict(tramo=f"{int(100*a)}-{int(100*b)}", n=int(i.sum()), predicho=round(100 * pr[i].mean(), 1), real=round(100 * y[i].mean(), 1),
                        cuota_justa=round(1 / y[i].mean(), 2)))
res["calibracion_prepartido_test"] = cal

# percentiles superiores (test) y condición 0-0 en el minuto M
RT = [r for r, t in zip(R, te) if t]; prt = pr[te]
res["top_biblioteca_test"] = {}
for q in (0.80, 0.90, 0.95, 0.99):
    thr = np.quantile(prt, q); S = [(r, p) for r, p in zip(RT, prt) if p >= thr]
    o = dict(n=len(S), predicho=round(100 * np.mean([p for _, p in S]), 1), real_1T=round(100 * np.mean([r["y"] for r, _ in S]), 1))
    for M in (10, 15, 20):
        s2 = [r for r, _ in S if r["m1"] is not None and all(x >= M for x in r["m1"])]
        if len(s2) >= 30:
            ac = np.mean([1 if r["m1"] else 0 for r in s2])
            o[f"0-0_min{M}"] = dict(n=len(s2), real=round(100 * ac, 1), cuota_justa=round(1 / ac, 2))
    res["top_biblioteca_test"][f"top{int(round(100*(1-q)))}%"] = o

# versión ingenua: % bruto de la temporada (lo que enseña una app) -> sobreestima
ING = [r for r in R if r["ing"] is not None and r["f"] >= 20250101]
cal_i = []
for a, b in [(.5, .6), (.6, .7), (.7, .8), (.8, .9), (.9, 1.01)]:
    s = [r for r in ING if a <= r["ing"] < b]
    if len(s) >= 30:
        cal_i.append(dict(tramo_bruto=f"{int(100*a)}-{int(min(100, 100*b))}", n=len(s), real=round(100 * np.mean([r["y"] for r in s]), 1),
                          liga=round(100 * np.mean([r["lr"] for r in s]), 1)))
res["ingenuo_temporada_test"] = cal_i

# base de 0-0 en el minuto M para todo el test (referencia)
base = {}
for M in (10, 15, 20):
    s2 = [r for r in RT if r["m1"] is not None and all(x >= M for x in r["m1"])]
    base[f"min{M}"] = dict(n=len(s2), real=round(100 * np.mean([1 if r["m1"] else 0 for r in s2]), 1))
res["base_0-0_test"] = base
json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1)
print(json.dumps(res, ensure_ascii=False, indent=1))
