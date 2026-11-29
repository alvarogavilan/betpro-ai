"""¿Pesa más la racha? Para cada partido desde julio 2025, con los partidos ANTERIORES de cada equipo:
% de sus partidos con gol en la 1ª parte en los últimos 5, 10, 15 y en todos. Se mide qué predice mejor el gol
en la 1ª parte (y el gol antes del descanso con 0-0 en el minuto 20): error cuadrático (Brier) y tabla por franjas.
Uso: python3 -I validar_forma.py <fc.json> <salida.json>"""
import json, sys
from collections import defaultdict
fc = json.load(open(sys.argv[1], encoding="utf-8")); OUT = sys.argv[2]
P = sorted(fc["partidos"], key=lambda p: p[1])
hist = defaultdict(list); liga_hist = defaultdict(list)
def cero(p, m):
    if p[8] is None: return None
    mins = [int(x) for x in p[8].split(",")] if p[8] else []
    return not any(x < m for x in mins[: p[4] + p[5]])
filas = []
for p in P:
    g = p[4] + p[5] > 0
    if p[1] >= 20250701:
        a, b = hist[p[2]], hist[p[3]]; L = liga_hist[p[0]]
        if len(a) >= 15 and len(b) >= 15 and len(L) >= 50:
            f = {}
            for k in (5, 10, 15):
                f[f"ult{k}"] = (sum(a[-k:]) + sum(b[-k:])) / (2 * k)
            f["todo"] = (sum(a) / len(a) + sum(b) / len(b)) / 2
            f["liga"] = sum(L[-300:]) / len(L[-300:])
            filas.append((f, g, cero(p, 20)))
    hist[p[2]].append(g); hist[p[3]].append(g); liga_hist[p[0]].append(g)
def brier(pred, real): return sum((x - y) ** 2 for x, y in zip(pred, real)) / len(real)
res = {"partidos": len(filas)}
real = [int(g) for _, g, _ in filas]
for k in ("liga", "todo", "ult5", "ult10", "ult15"):
    res[f"brier_{k}"] = round(brier([f[k] for f, _, _ in filas], real), 5)
# mezcla liga + w * (forma - liga): buscar w
best = {}
for fk in ("todo", "ult10", "ult15", "ult5"):
    sc = []
    for w in [i / 20 for i in range(0, 21)]:
        sc.append((brier([f["liga"] + w * (f[fk] - f["liga"]) for f, _, _ in filas], real), w))
    best[fk] = dict(brier=round(min(sc)[0], 5), peso=min(sc)[1])
res["mejorPeso"] = best
# mezcla de dos: liga + a*(todo-liga) + b*(ult10-todo)
sc = []
for a in [i / 10 for i in range(0, 11)]:
    for b in [i / 10 for i in range(0, 11)]:
        sc.append((brier([f["liga"] + a * (f["todo"] - f["liga"]) + b * (f["ult10"] - f["todo"]) for f, _, _ in filas], real), a, b))
m = min(sc); res["todoMasRacha10"] = dict(brier=round(m[0], 5), pesoHistorico=m[1], pesoRacha=m[2])
# tabla por franjas de la racha (últimos 10)
tab = defaultdict(lambda: [0, 0, 0.0])
for f, g, _ in filas:
    k = "<55 %" if f["ult10"] < .55 else "55-65 %" if f["ult10"] < .65 else "65-75 %" if f["ult10"] < .75 else "75-85 %" if f["ult10"] < .85 else "85 %+"
    t = tab[k]; t[0] += 1; t[1] += g; t[2] += f["todo"]
res["porRacha10"] = {k: dict(partidos=v[0], golPrimeraParte=round(100 * v[1] / v[0], 1), historicoCompleto=round(100 * v[2] / v[0], 1)) for k, v in sorted(tab.items())}
json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1)
print(json.dumps(res, ensure_ascii=False, indent=1))
