"""Prueba del método del usuario sobre los últimos meses, a ciegas (solo datos anteriores a cada partido).
Partidos de la biblioteca (fc.json) con minuto del 1er gol, jugados desde el 01/07/2026. Para cada uno que va 0-0 en
el minuto m (15 o 20): probabilidad = liga + 30 % (equipos - liga) + 10 % (racha - histórico), igual que la app.
Si supera el listón, se apuesta 100 € a «gol en la 1ª parte» a cuota fija (1.44 / 1.50 / 1.60, las que usa el usuario).
No hay remates en directo en estas fuentes: la criba de 5+ remates no se puede aplicar aquí (se dice aparte).
Uso: python3 -I prueba.py <fc.json> <salida.json>
"""
import json, sys
from collections import defaultdict
FC, OUT = sys.argv[1:3]
fc = json.load(open(FC, encoding="utf-8"))
P = sorted([p for p in fc["partidos"] if p[4] is not None], key=lambda p: p[1])
INI = 20260701
def primer(p):
    if p[8] is None: return None
    if p[8] == "": return 999
    return min(int(x) for x in p[8].split(","))
eq0 = defaultdict(lambda: defaultdict(lambda: [0, 0]))   # equipo -> minuto -> [veces 0-0, gol antes del descanso]
li0 = defaultdict(lambda: defaultdict(lambda: [0, 0]))
g1 = defaultdict(list)                                    # equipo -> lista de 1ª parte con gol
apuestas = []
for p in P:
    f = primer(p); gol1 = p[4] + p[5] > 0
    if p[1] >= INI and f is not None:
        for m in (15, 20):
            if f < m: continue    # ya había gol
            L = li0[p[0]][m]
            if L[0] < 30: continue
            liga = L[1] / L[0]
            a, b = eq0[p[2]][m], eq0[p[3]][m]; n0 = a[0] + b[0]
            eq = (a[1] + b[1]) / n0 if n0 else liga
            ha, hb = g1[p[2]], g1[p[3]]
            if len(ha) < 8 or len(hb) < 8: continue
            todo = (sum(ha) / len(ha) + sum(hb) / len(hb)) / 2
            racha = (sum(ha[-10:]) / len(ha[-10:]) + sum(hb[-10:]) / len(hb[-10:])) / 2
            prob = liga + 0.3 * (eq - liga) * min(1, n0 / 40) + 0.1 * (racha - todo)
            apuestas.append(dict(fecha=p[1], liga=p[0], m=m, prob=prob, ok=gol1 and f >= m))
    if f is not None:
        for m in (10, 15, 20, 25, 30):
            if f >= m:
                for t in (p[2], p[3]): x = eq0[t][m]; x[0] += 1; x[1] += gol1
                x = li0[p[0]][m]; x[0] += 1; x[1] += gol1
    g1[p[2]].append(gol1); g1[p[3]].append(gol1)
nombre = {i: f"{l['pais']} - {l['nombre']}" for i, l in enumerate(fc["ligas"])}
res = {}
for m in (15, 20):
    for umbral in (0.0, 0.55, 0.60, 0.65, 0.70):
        sel = [a for a in apuestas if a["m"] == m and a["prob"] >= umbral]
        if not sel: continue
        n = len(sel); w = sum(a["ok"] for a in sel); pm = sum(a["prob"] for a in sel) / n
        fila = dict(apuestas=n, acierto=round(100 * w / n, 1), probMedia=round(100 * pm, 1), cuotaMinima=round(n / w, 2) if w else None)
        for c in (1.44, 1.50, 1.60, 1.70):
            ben = w * (c - 1) * 100 - (n - w) * 100
            meses = defaultdict(float)
            for a in sel: meses[str(a["fecha"])[:6]] += (c - 1) * 100 if a["ok"] else -100
            fila[f"cuota {c:.2f}"] = dict(beneficio=round(ben), roi=round(ben / n, 1), meses={k: round(v) for k, v in sorted(meses.items())},
                                          mesesPositivos=sum(1 for v in meses.values() if v > 0), mesesTotales=len(meses))
        res[f"min {m} · prob ≥ {int(umbral * 100)} %"] = fila
# por franja de probabilidad (calibración)
cal = defaultdict(lambda: [0, 0])
for a in apuestas:
    if a["m"] == 15:
        k = "<55 %" if a["prob"] < .55 else "55-60 %" if a["prob"] < .6 else "60-65 %" if a["prob"] < .65 else "65-70 %" if a["prob"] < .7 else "70 %+"
        cal[k][0] += 1; cal[k][1] += a["ok"]
ligas = defaultdict(lambda: [0, 0])
for a in apuestas:
    if a["m"] == 15 and a["prob"] >= 0.65: ligas[nombre[a["liga"]]][0] += 1; ligas[nombre[a["liga"]]][1] += a["ok"]
out = dict(partidosEvaluados=len({(a['fecha'], a['liga'], a['m']) for a in apuestas}), situaciones=len(apuestas), resultados=res,
           calibracionMin15={k: dict(partidos=v[0], real=round(100 * v[1] / v[0], 1)) for k, v in sorted(cal.items())},
           ligasMin15Prob65={k: dict(apuestas=v[0], acierto=round(100 * v[1] / v[0], 1)) for k, v in sorted(ligas.items(), key=lambda kv: -kv[1][0])})
json.dump(out, open(OUT, "w"), ensure_ascii=False, indent=1)
print("situaciones", len(apuestas))
for k, v in res.items():
    print(f"== {k}: {v['apuestas']} ap · acierto {v['acierto']} % (prob media {v['probMedia']} %) · cuota mínima {v['cuotaMinima']}")
    for c in ("1.44", "1.50", "1.60", "1.70"):
        x = v[f"cuota {c}"]; print(f"     a {c}: {x['beneficio']:+d} € ({x['roi']:+.1f} %) · meses + {x['mesesPositivos']}/{x['mesesTotales']} · {x['meses']}")
print("calibración min 15:", out["calibracionMin15"])
print("ligas (min 15, ≥65 %):", list(out["ligasMin15Prob65"].items())[:15])
