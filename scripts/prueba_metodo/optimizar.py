"""Optimización honesta del método: se eligen los ajustes con jul-sep 2026 y se comprueban a ciegas en oct-nov 2026.
Ajustes: peso del histórico de los equipos (0.3/0.5/0.7), peso de la racha (0.1/0.2), minuto de entrada (12/15/17),
listón de probabilidad (0.62-0.70) y filtro de liga (% de gol en la 1ª de la liga, con datos anteriores).
Uso: python3 -I optimizar.py <fc.json> <salida.json>"""
import json, sys, itertools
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
MINS = (12, 15, 17)
eq0 = defaultdict(lambda: defaultdict(lambda: [0, 0])); li0 = defaultdict(lambda: defaultdict(lambda: [0, 0])); lig1 = defaultdict(lambda: [0, 0])
g1 = defaultdict(list); casos = []
for p in P:
    f = primer(p); gol = p[4] + p[5] > 0
    if p[1] >= 20260701 and f is not None:
        for m in MINS:
            if f < m: continue
            L = li0[p[0]][m]
            if L[0] < 30 or len(g1[p[2]]) < 8 or len(g1[p[3]]) < 8: continue
            a, b = eq0[p[2]][m], eq0[p[3]][m]
            ha, hb = g1[p[2]], g1[p[3]]
            casos.append(dict(f=p[1], m=m, liga=L[1] / L[0], ligaG1=lig1[p[0]][1] / max(1, lig1[p[0]][0]), n0=a[0] + b[0], eq=(a[1] + b[1]) / max(1, a[0] + b[0]),
                              todo=(sum(ha) / len(ha) + sum(hb) / len(hb)) / 2, racha=(sum(ha[-10:]) / 10 + sum(hb[-10:]) / 10) / 2, ok=gol and f >= m))
    if f is not None:
        for m in MINS:
            if f >= m:
                for t in (p[2], p[3]): x = eq0[t][m]; x[0] += 1; x[1] += gol
                x = li0[p[0]][m]; x[0] += 1; x[1] += gol
    x = lig1[p[0]]; x[0] += 1; x[1] += gol
    g1[p[2]].append(gol); g1[p[3]].append(gol)
def ev(sel, c=1.50):
    n = len(sel); w = sum(x["ok"] for x in sel)
    return dict(apuestas=n, acierto=round(100 * w / n, 1) if n else None, roi150=round(100 * (w * (c - 1) - (n - w)) / n, 1) if n else None,
                roi144=round(100 * (w * 0.44 - (n - w)) / n, 1) if n else None)
res = []
for we, wr, m, th, lf in itertools.product((0.3, 0.5, 0.7), (0.1, 0.2), MINS, (0.62, 0.64, 0.65, 0.66, 0.68, 0.70), (0.0, 0.70, 0.74)):
    def prob(x): return x["liga"] + we * (x["eq"] - x["liga"]) * min(1, x["n0"] / 40) + wr * (x["racha"] - x["todo"])
    sel = [x for x in casos if x["m"] == m and x["ligaG1"] >= lf and prob(x) >= th]
    tr = [x for x in sel if x["f"] < 20261001]; te = [x for x in sel if x["f"] >= 20261001]
    if len(tr) < 60: continue
    res.append(dict(pesoEquipos=we, pesoRacha=wr, minuto=m, liston=th, ligaMin=lf, entreno=ev(tr), prueba=ev(te)))
res.sort(key=lambda r: -r["entreno"]["roi150"])
base = next(r for r in res if r["pesoEquipos"] == 0.3 and r["pesoRacha"] == 0.1 and r["minuto"] == 15 and r["liston"] == 0.65 and r["ligaMin"] == 0.0)
json.dump(dict(casos=len(casos), base=base, mejoresEnEntreno=res[:15]), open(OUT, "w"), ensure_ascii=False, indent=1)
print("casos", len(casos)); print("BASE (la app):", base)
print("Elegidos con jul-sep (top 10) y su resultado a ciegas en oct-nov:")
for r in res[:10]: print(f"  eq {r['pesoEquipos']} racha {r['pesoRacha']} min {r['minuto']} listón {r['liston']} liga≥{r['ligaMin']} | entreno {r['entreno']} | PRUEBA {r['prueba']}")
