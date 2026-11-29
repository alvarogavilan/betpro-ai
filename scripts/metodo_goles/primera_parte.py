"""Solo goles en la 1ª parte: comparación «como antes» (cuota fija 1.44) frente a «realista» (cuota de la casa por
situación y entrar solo con valor), día a día, a ciegas. Situaciones: 0-0 en el minuto 10/12/15 y 1 gol en el 15/20.
Probabilidad = liga + 0,7·(equipos − liga)·min(1, n/40) + 0,2·(racha − histórico), solo con partidos anteriores.
Periodo de prueba: 01/07/2025 - hoy (lo anterior solo sirve de historial).
Uso: python3 -I primera_parte.py <fc.json> <salida.json>"""
import json, re, sys, unicodedata
from collections import defaultdict
FC, OUT = sys.argv[1:3]
fc = json.load(open(FC, encoding="utf-8"))
def _n(x): return re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFKD", str(x)).encode("ascii", "ignore").decode().lower()).strip()
CLUB = [f"{_n(fc['ligas'][l]['pais'])}|{_n(n)}" for n, l in fc["equipos"]]
LG1 = {i: (l.get("pctGol1T") or 0) / 100 for i, l in enumerate(fc["ligas"])}
SIT = [(10, 0), (12, 0), (15, 0), (15, 1), (20, 1)]
P = []
for p in fc["partidos"]:
    if p[4] is None or p[8] is None: continue
    mins = sorted(int(x) for x in p[8].split(",")) if p[8] else []
    P.append((p[1], p[0], CLUB[p[2]], CLUB[p[3]], p[4] + p[5], mins, len(mins) == p[6] + p[7]))
P.sort()
def estado(x, m, g):
    f, li, a, b, g1, mins, completo = x; m1 = mins[:g1]
    if g == 0: return None if (m1 and m1[0] < m) else (g1 > 0)
    if not completo or sum(1 for t in m1 if t < m) != g: return None
    return len(m1) > g
hl = defaultdict(lambda: [0, 0]); he = defaultdict(lambda: [0, 0]); ult = defaultdict(list)
casos = []
for ix, x in enumerate(P):
    f, li, a, b = x[0], x[1], x[2], x[3]
    for s in SIT:
        e = estado(x, *s)
        if e is None: continue
        L, A, B = hl[(li, s)], he[(a, s)], he[(b, s)]
        if f >= 20250701 and L[0] >= 30 and len(ult[(a, s)]) >= 5 and len(ult[(b, s)]) >= 5:
            liga = L[1] / L[0]; n0 = A[0] + B[0]; eq = (A[1] + B[1]) / n0
            ra, rb = ult[(a, s)][-10:], ult[(b, s)][-10:]
            racha = (sum(ra) / len(ra) + sum(rb) / len(rb)) / 2; todo = (A[1] / A[0] + B[1] / B[0]) / 2
            prob = liga + 0.7 * (eq - liga) * min(1, n0 / 40) + 0.2 * (racha - todo)
            casos.append(dict(id=ix, f=f, s=s, prob=prob, ok=e, casa=1 / (liga * 1.06), lg1=LG1[li]))
        L[0] += 1; L[1] += e; A[0] += 1; A[1] += e; B[0] += 1; B[1] += e
        ult[(a, s)].append(e); ult[(b, s)].append(e)
def resumen(sel, cuota):
    dias = defaultdict(lambda: [0, 0, 0.0]); n = len(sel); w = 0; ben = 0.0
    for c in sel:
        q = cuota(c); g = (q - 1) * 100 if c["ok"] else -100
        k = f"{str(c['f'])[:4]}-{str(c['f'])[4:6]}-{str(c['f'])[6:]}"; d = dias[k]; d[0] += 1; d[1] += c["ok"]; d[2] += g; w += c["ok"]; ben += g
    D = dict(sorted(dias.items())); meses = defaultdict(float)
    for k, v in D.items(): meses[k[:7]] += v[2]
    return dict(apuestas=n, acierto=round(100 * w / n, 1) if n else None, beneficio=round(ben), roi=round(ben / n, 1) if n else None,
                cuotaMedia=round(sum(cuota(c) for c in sel) / n, 2) if n else None, dias=len(D), apuestasDia=round(n / len(D), 1) if D else 0,
                diasPositivos=sum(1 for v in D.values() if v[2] > 0), diasNegativos=sum(1 for v in D.values() if v[2] < 0),
                mesesPositivos=sum(1 for v in meses.values() if v > 0), mesesTotales=len(meses),
                meses={k: round(v) for k, v in sorted(meses.items())}, detalleDias={k: dict(apuestas=v[0], aciertos=v[1], beneficio=round(v[2])) for k, v in D.items()})
R = {}
# A: como antes (0-0 en el minuto 12, prob >= 66 %, liga >= 74 %, cuota fija 1.44)
A = [c for c in casos if c["s"] == (12, 0) and c["prob"] >= 0.66 and c["lg1"] >= 0.74]
R["A · como antes (cuota fija 1.44)"] = resumen(A, lambda c: 1.44)
R["A · misma selección con la cuota real de la casa"] = resumen(A, lambda c: c["casa"])
# B: realista, entrar solo con valor (prob x cuota de la casa >= 1 + margen) y cuota 1.40-1.70
for umbral in (0.03, 0.06, 0.10):
    for sits, nombre in ((((10, 0), (12, 0)), "0-0 en el 10-12"), (((10, 0), (12, 0), (15, 0)), "0-0 en el 10-15"), (((10, 0), (12, 0), (15, 0), (15, 1), (20, 1)), "todas las de la 1ª parte")):
        sel = [c for c in casos if c["s"] in sits and c["prob"] * c["casa"] >= 1 + umbral and 1.40 <= c["casa"] <= 1.70]
        # un partido, una apuesta (la primera situación en la que entra)
        vistos = set(); unico = []
        for c in sorted(sel, key=lambda c: (c["f"], c["s"])):
            if c["id"] in vistos: continue
            vistos.add(c["id"]); unico.append(c)
        R[f"B · valor ≥{int(umbral*100)} % · {nombre}"] = resumen(unico, lambda c: c["casa"])
json.dump(R, open(OUT, "w"), ensure_ascii=False, indent=1)
for k, v in R.items():
    print(f"{k}: {v['apuestas']} ap ({v['apuestasDia']}/día) · {v['acierto']} % · cuota {v['cuotaMedia']} · {v['beneficio']:+d} € ({v['roi']:+.1f} %) · días +{v['diasPositivos']}/−{v['diasNegativos']} de {v['dias']} · meses +{v['mesesPositivos']}/{v['mesesTotales']}")
