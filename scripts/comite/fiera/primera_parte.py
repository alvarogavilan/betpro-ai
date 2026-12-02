"""Búsqueda exhaustiva de goles en la 1ª parte en directo (ligas menores, 245 ligas, fc.json).
Situación: minuto m con g goles. Apuesta: «otro gol antes del descanso».
Probabilidad del método = liga + equipos + racha (solo partidos anteriores) + efecto del marcador aprendido en entrenamiento.
Cuota de mercado (no hay histórico de cuotas en directo de estas ligas) con dos supuestos:
  optimista: la casa usa liga+equipos y el reloj, pero NO el efecto del marcador; margen 6 %
  dura:      la casa sabe lo mismo que el método (incluido el marcador) menos 1 punto; margen 6 %
Walk-forward: elegir en 2022-2024, validar ene-jun 2025, prueba a ciegas jul 2025-nov 2026."""
import json, math, sys, itertools, numpy as np, pandas as pd
from collections import defaultdict
fc = json.load(open(sys.argv[1], encoding="utf-8"))
RESTO = [1, .9912, .9781, .9613, .9439, .9235, .9024, .8814, .8611, .8414, .8202, .8004, .7808, .7583, .7349, .7139, .6936, .6721, .6516, .6298, .6084, .5871,
         .5658, .5448, .5236, .5019, .4824, .4601, .4387, .415, .3928, .3713, .347, .3259, .3017, .2799, .259, .2368, .2141, .1915, .1685, .1467, .1238, .1, .0749, .03, .01]
MINS = [10, 12, 14, 16, 18, 20, 22, 25, 28, 30]
LG = {i: (l.get("pctGol1T") or 0) / 100 for i, l in enumerate(fc["ligas"])}
NOMB = {i: f"{l['pais']} - {l['nombre']}" for i, l in enumerate(fc["ligas"])}
P = sorted([p for p in fc["partidos"] if p[4] is not None and p[8] is not None], key=lambda p: p[1])
hl = defaultdict(lambda: [0, 0]); he = defaultdict(lambda: [0, 0]); ult = defaultdict(list)
rows = []
for p in P:
    li, f, a, b = p[0], p[1], p[2], p[3]; g1 = p[4] + p[5]
    mins = sorted(int(x) for x in p[8].split(",")) if p[8] else []; m1 = mins[:g1]
    gt = (p[6] or 0) + (p[7] or 0)
    ok = len(mins) == gt and (g1 == 0 or mins[g1 - 1] <= 52) and (g1 == len(mins) or mins[g1] >= 46)   # minutos completos y coherentes
    e = g1 > 0; L, A, B = hl[li], he[a], he[b]
    if ok and L[0] >= 30 and A[0] >= 5 and B[0] >= 5:
        liga = L[1] / L[0]; n0 = A[0] + B[0]; eq = (A[1] + B[1]) / n0
        ra, rb = ult[a][-8:], ult[b][-8:]; racha = (sum(ra) / len(ra) + sum(rb) / len(rb)) / 2; todo = (A[1] / A[0] + B[1] / B[0]) / 2
        prob = min(.97, max(.05, liga + 0.7 * (eq - liga) * min(1, n0 / 40) + 0.2 * (racha - todo)))
        pm = min(.97, max(.05, liga + 0.7 * (eq - liga) * min(1, n0 / 40)))      # lo que sabe la casa (sin racha)
        for m in MINS:
            g = sum(1 for x in m1 if x < m); mas = any(x >= m for x in m1)
            rows.append((f, li, m, min(g, 3), prob, pm, liga, LG[li], int(mas)))
    L[0] += 1; L[1] += e; A[0] += 1; A[1] += e; B[0] += 1; B[1] += e; ult[a].append(e); ult[b].append(e)
D = pd.DataFrame(rows, columns=["f", "li", "m", "g", "prob", "pm", "liga", "lg", "y"])
D["fecha"] = pd.to_datetime(D.f.astype(str)); D["fase"] = np.where(D.f < 20250101, "train", np.where(D.f < 20250701, "valid", "test"))
lam = lambda p: -np.log(1 - p)
D["base"] = 1 - np.exp(-lam(D.prob) * np.array(RESTO)[D.m])          # sin efecto del marcador
D["basem"] = 1 - np.exp(-lam(D.pm) * np.array(RESTO)[D.m])
# efecto del marcador aprendido SOLO en entrenamiento: razón real/base por (m, g)
T = D[D.fase == "train"].groupby(["m", "g"]).apply(lambda x: lam(x.y.mean().clip(.01, .99)) / lam(x.base).mean()).rename("k").reset_index()
D = D.merge(T, on=["m", "g"], how="left")
D["p_met"] = 1 - np.exp(-lam(D.base.clip(.01, .99)) * D.k)
D["cuota_opt"] = 1 / (D.basem * 1.06)                                    # casa sin efecto del marcador
D["baseliga"] = 1 - np.exp(-lam(D.liga.clip(.05, .97)) * np.array(RESTO)[D.m])
D["cuota_liga"] = 1 / (D.baseliga * 1.06)                                 # casa que solo mira la media de la liga y el reloj
D["cuota_dura"] = 1 / ((D.p_met - 0.01).clip(.02, .99) * 1.06)            # casa casi tan lista como el método
for s in ("liga", "opt", "dura"):
    D[f"pnl_{s}"] = np.where(D.y == 1, D[f"cuota_{s}"] - 1, -1.0)
    D[f"val_{s}"] = D.p_met * D[f"cuota_{s}"] - 1
print("filas", len(D), D.groupby("fase").size().to_dict())
def ev(x, s):
    return dict(n=len(x), roi=round(100 * x[f"pnl_{s}"].mean(), 2) if len(x) else None, acierto=round(100 * x.y.mean(), 1) if len(x) else None,
                cuota=round(x[f"cuota_{s}"].mean(), 2) if len(x) else None)
celdas = []
for m, g, lgmin, pmin, vmin, cmin in itertools.product(MINS, [0, 1, 2, 3], [0, .70, .74, .78], [.45, .55, .62, .68, .74, .80], [-1, 0, .03, .06, .10], [1.25, 1.40, 1.50, 1.70]):
    celdas.append((m, g, lgmin, pmin, vmin, cmin))
res = {}
G = {k: v for k, v in D.groupby(["m", "g"])}
for s in ("liga", "opt", "dura"):
    out = []
    for m, g, lgmin, pmin, vmin, cmin in celdas:
        X = G.get((m, g))
        if X is None: continue
        X = X[(X.lg >= lgmin) & (X.p_met >= pmin) & (X[f"val_{s}"] >= vmin) & (X[f"cuota_{s}"] >= cmin)]
        tr = X[X.fase == "train"]
        if len(tr) < 80: continue
        out.append(dict(m=m, g=g, lg=lgmin, p=pmin, v=vmin, c=cmin, train=ev(tr, s), valid=ev(X[X.fase == "valid"], s), test=ev(X[X.fase == "test"], s)))
    sel = [o for o in out if o["train"]["roi"] > 0 and (o["valid"]["roi"] or -1) > 0 and o["valid"]["n"] >= 25]
    sel.sort(key=lambda o: -(o["train"]["roi"] * math.sqrt(o["train"]["n"]) + o["valid"]["roi"] * math.sqrt(o["valid"]["n"])))
    tp = [o["test"]["roi"] for o in sel if o["test"]["n"] >= 30]
    res[s] = dict(celdas=len(out), pasan_train_valid=len(sel), test_positivas=sum(1 for x in tp if x > 0), test_roi_medio=round(float(np.mean(tp)), 2) if tp else None,
                  top=sel[:25], todas_train_pos=sum(1 for o in out if o["train"]["roi"] > 0))
    print(s, {k: v for k, v in res[s].items() if k != "top"})
    for o in sel[:8]: print("  ", o["m"], o["g"], o["lg"], o["p"], o["v"], o["c"], o["train"], o["valid"], o["test"])
# tabla real de situaciones (frecuencia real del «otro gol») con cuota justa
sit = D.groupby(["m", "g"]).agg(n=("y", "size"), pct=("y", "mean"), k=("k", "first")).reset_index()
res["situaciones"] = [dict(m=int(r.m), g=int(r.g), n=int(r.n), pct=round(100 * r.pct, 1), cuota_justa=round(1 / r.pct, 2), efecto_marcador=round(float(r.k), 2)) for r in sit.itertuples()]
# libro a ciegas de la mejor regla (supuesto optimista) para la cartera
MEJOR = "liga" if res["liga"]["top"] else "opt"
if res[MEJOR]["top"]:
    b = res[MEJOR]["top"][0]; res["mejor"] = dict(supuesto=MEJOR, **b)
    X = D[(D.m == b["m"]) & (D.g == b["g"]) & (D.lg >= b["lg"]) & (D.p_met >= b["p"]) & (D["val_" + MEJOR] >= b["v"]) & (D["cuota_" + MEJOR] >= b["c"]) & (D.fase == "test")]
    X.assign(clave=X.f.astype(str) + "|" + X.li.astype(str) + "|" + X.index.astype(str))[["fecha", "li", "m", "g", "p_met", "cuota_liga", "cuota_opt", "cuota_dura", "y", "pnl_liga", "pnl_opt", "pnl_dura"]].to_csv("libro_1T_test.csv", index=False)
    res["mejor_regla_ligas"] = X.groupby("li").agg(n=("y", "size"), roi=("pnl_" + MEJOR, "mean")).sort_values("n", ascending=False).head(25).assign(liga=lambda x: x.index.map(NOMB)).round(3).to_dict("records")
json.dump(res, open("resultados_primera_parte.json", "w"), ensure_ascii=False, default=float)
