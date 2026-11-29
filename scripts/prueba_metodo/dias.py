"""Apuestas por día y balance diario del método optimizado (jul-nov 2026, a ciegas, solo datos anteriores).
Método: 0-0 en el minuto 12; prob = liga + 0,7·(equipos − liga) + 0,2·(racha − histórico); prob ≥ listón; liga con ≥ 74 %
de gol en la 1ª parte (con sus partidos anteriores). Se comparan listones 0,66 / 0,68 / 0,70 y cuotas 1.44 / 1.50.
Uso: python3 -I dias.py <fc.json> <salida.json>"""
import json, sys
from collections import defaultdict
FC, OUT = sys.argv[1:3]
fc = json.load(open(FC, encoding="utf-8"))
import re, unicodedata
def _n(x): return re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFKD", str(x)).encode("ascii", "ignore").decode().lower()).strip()
CLUB = [f"{_n(fc['ligas'][l]['pais'])}|{_n(n)}" for n, l in fc["equipos"]]   # mismo club en varias ligas de su país = un historial
P = sorted([[p[0], p[1], CLUB[p[2]], CLUB[p[3]]] + p[4:] for p in fc["partidos"] if p[4] is not None], key=lambda p: p[1])
def primer(p):
    if p[8] is None: return None
    return 999 if p[8] == "" else min(int(x) for x in p[8].split(","))
M = 12
eq0 = defaultdict(lambda: [0, 0]); li0 = defaultdict(lambda: [0, 0]); lig1 = defaultdict(lambda: [0, 0]); g1 = defaultdict(list)
casos = []; ligas_con_datos = set()
nombre = {i: f"{l['pais']} - {l['nombre']}" for i, l in enumerate(fc["ligas"])}
for p in P:
    f = primer(p); gol = p[4] + p[5] > 0
    if p[1] >= 20260701 and f is not None:
        ligas_con_datos.add(p[0])
        if f >= M:
            L = li0[p[0]]
            if L[0] >= 30 and len(g1[p[2]]) >= 8 and len(g1[p[3]]) >= 8:
                a, b = eq0[p[2]], eq0[p[3]]; n0 = a[0] + b[0]; liga = L[1] / L[0]; eq = (a[1] + b[1]) / n0 if n0 else liga
                ha, hb = g1[p[2]], g1[p[3]]
                todo = (sum(ha) / len(ha) + sum(hb) / len(hb)) / 2; racha = (sum(ha[-10:]) / 10 + sum(hb[-10:]) / 10) / 2
                prob = liga + 0.7 * (eq - liga) * min(1, n0 / 40) + 0.2 * (racha - todo)
                lg = lig1[p[0]][1] / max(1, lig1[p[0]][0])
                casos.append(dict(f=p[1], prob=prob, lg=lg, ok=gol, liga=nombre[p[0]]))
    if f is not None and f >= M:
        for t in (p[2], p[3]): eq0[t][0] += 1; eq0[t][1] += gol
        li0[p[0]][0] += 1; li0[p[0]][1] += gol
    lig1[p[0]][0] += 1; lig1[p[0]][1] += gol
    g1[p[2]].append(gol); g1[p[3]].append(gol)
out = {"ligasConPartidos": len(ligas_con_datos)}
for th in (0.66, 0.68, 0.70):
    sel = [c for c in casos if c["prob"] >= th and c["lg"] >= 0.74]
    for cu in (1.44, 1.50):
        dias = defaultdict(lambda: [0, 0, 0.0])
        for c in sel:
            k = f"{str(c['f'])[:4]}-{str(c['f'])[4:6]}-{str(c['f'])[6:]}"; d = dias[k]; d[0] += 1; d[1] += c["ok"]; d[2] += (cu - 1) * 100 if c["ok"] else -100
        n = len(sel); w = sum(c["ok"] for c in sel); D = dict(sorted(dias.items()))
        pos = sum(1 for v in D.values() if v[2] > 0); neg = sum(1 for v in D.values() if v[2] < 0); cero = sum(1 for v in D.values() if v[2] == 0)
        meses = defaultdict(float)
        for k, v in D.items(): meses[k[:7]] += v[2]
        out[f"liston {int(th*100)} · cuota {cu:.2f}"] = dict(apuestas=n, acierto=round(100 * w / n, 1) if n else None, beneficio=round((w * (cu - 1) - (n - w)) * 100),
            diasConApuestas=len(D), apuestasPorDia=round(n / len(D), 1) if D else 0, diasPositivos=pos, diasNegativos=neg, diasNeutros=cero,
            meses={k: round(v) for k, v in sorted(meses.items())},
            dias={k: dict(apuestas=v[0], aciertos=v[1], beneficio=round(v[2])) for k, v in D.items()})
json.dump(out, open(OUT, "w"), ensure_ascii=False, indent=1)
for k, v in out.items():
    if k.startswith("liston"): print(f"{k}: {v['apuestas']} ap · {v['acierto']} % · {v['beneficio']:+d} € · {v['diasConApuestas']} días con apuestas ({v['apuestasPorDia']}/día) · días + {v['diasPositivos']} / − {v['diasNegativos']} / = {v['diasNeutros']} · meses {v['meses']}")
print("ligas con partidos jul-nov:", out["ligasConPartidos"])
