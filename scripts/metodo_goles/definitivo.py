"""Prueba definitiva de la regla actual de los avisos, a ciegas y con todas las ligas de la biblioteca (fc.json).
Regla: 0-0 en el minuto 12, probabilidad del método >= 66 % y liga apta (>= 74 % de partidos con gol en la 1ª parte).
El partido queda vigilado y se apuesta SOLO cuando la cuota de «más de 0.5 en la 1ª parte» llega a 1.50 y sigue 0-0.
Se cobra a 1.50 exactos (a veces se pilla algo más: así el resultado es prudente).
Cuota en directo simulada con dos supuestos de mercado:
  prudente: la casa sabe casi tanto como el método (probabilidad del método − 3 puntos)  -> se llega a 1.50 más tarde
  liga:     la casa solo mira la media de la liga                                         -> se llega a 1.50 antes
Probabilidad = liga + 0,7·(equipos − liga)·min(1, n/40) + 0,2·(racha − histórico), solo con partidos anteriores.
Uso: python3 -I definitivo.py <fc.json> <salida.json> [apuesta €]"""
import json, math, re, sys, unicodedata
from collections import defaultdict
FC, OUT = sys.argv[1:3]; STAKE = float(sys.argv[3]) if len(sys.argv) > 3 else 20
fc = json.load(open(FC, encoding="utf-8"))
RESTO = [1, .9912, .9781, .9613, .9439, .9235, .9024, .8814, .8611, .8414, .8202, .8004, .7808, .7583, .7349, .7139, .6936, .6721, .6516, .6298, .6084, .5871,
         .5658, .5448, .5236, .5019, .4824, .4601, .4387, .415, .3928, .3713, .347, .3259, .3017, .2799, .259, .2368, .2141, .1915, .1685, .1467, .1238, .1, .0749, .03, .01]
def _n(x): return re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFKD", str(x)).encode("ascii", "ignore").decode().lower()).strip()
CLUB = [f"{_n(fc['ligas'][l]['pais'])}|{_n(n)}" for n, l in fc["equipos"]]
LG1 = {i: (l.get("pctGol1T") or 0) / 100 for i, l in enumerate(fc["ligas"])}
NOMBRE = {i: f"{l['pais']} - {l['nombre']}" for i, l in enumerate(fc["ligas"])}
P = []
for p in fc["partidos"]:
    if p[4] is None or p[8] is None: continue
    mins = sorted(int(x) for x in p[8].split(",")) if p[8] else []
    P.append((p[1], p[0], CLUB[p[2]], CLUB[p[3]], p[4] + p[5], mins))
P.sort()
M0 = 12
def minuto150(p_mkt):
    """Primer minuto (>= 12) en que la cuota con 0-0 llega a 1.50, si el mercado da p_mkt en el minuto 12."""
    lam0 = -math.log(1 - min(0.97, max(0.05, p_mkt)))
    for m in range(M0, 41):
        p = 1 - math.exp(-lam0 * RESTO[m] / RESTO[M0])
        if 1 / (p * 1.06) >= 1.5: return m
    return None
hl = defaultdict(lambda: [0, 0]); he = defaultdict(lambda: [0, 0]); ult = defaultdict(list)
sel = []
for x in P:
    f, li, a, b, g1, mins = x
    m1 = mins[:g1]
    if m1 and m1[0] < M0: continue                     # ya había gol antes del 12: no hay situación
    e = g1 > 0
    L, A, B = hl[li], he[a], he[b]
    if f >= 20250701 and L[0] >= 30 and len(ult[a]) >= 5 and len(ult[b]) >= 5:
        liga = L[1] / L[0]; n0 = A[0] + B[0]; eq = (A[1] + B[1]) / n0
        ra, rb = ult[a][-10:], ult[b][-10:]
        racha = (sum(ra) / len(ra) + sum(rb) / len(rb)) / 2; todo = (A[1] / A[0] + B[1] / B[0]) / 2
        prob = liga + 0.7 * (eq - liga) * min(1, n0 / 40) + 0.2 * (racha - todo)
        if prob >= 0.66 and LG1[li] >= 0.74:
            sel.append(dict(f=f, li=li, prob=prob, m1=m1, mP=minuto150(prob - 0.03), mL=minuto150(liga)))
    L[0] += 1; L[1] += e; A[0] += 1; A[1] += e; B[0] += 1; B[1] += e
    ult[a].append(e); ult[b].append(e)

def resumen(clave):
    dias = defaultdict(lambda: [0, 0, 0.0]); n = w = 0; ben = 0.0; vig = len(sel); gol_antes = 0; ligas = defaultdict(lambda: [0, 0.0])
    for c in sel:
        m = c[clave]
        if m is None: continue
        if c["m1"] and c["m1"][0] < m: gol_antes += 1; continue      # marcaron antes de llegar a 1.50: no se apuesta
        ok = bool(c["m1"]); g = STAKE * 0.5 if ok else -STAKE
        k = f"{str(c['f'])[:4]}-{str(c['f'])[4:6]}-{str(c['f'])[6:]}"; d = dias[k]; d[0] += 1; d[1] += ok; d[2] += g
        n += 1; w += ok; ben += g; ligas[NOMBRE[c["li"]]][0] += 1; ligas[NOMBRE[c["li"]]][1] += g
    D = dict(sorted(dias.items())); meses = defaultdict(float); mn = defaultdict(int)
    for k, v in D.items(): meses[k[:7]] += v[2]; mn[k[:7]] += v[0]
    anio = [v for k, v in D.items() if k.startswith("2026")]
    return dict(vigilados=vig, golAntes=gol_antes, apuestas=n, acierto=round(100 * w / n, 1) if n else None, beneficio=round(ben), roi=round(100 * ben / (n * STAKE), 1) if n else None,
                minutoMedio=round(sum(c[clave] for c in sel if c[clave]) / max(1, sum(1 for c in sel if c[clave])), 1),
                dias=len(D), diasPositivos=sum(1 for v in D.values() if v[2] > 0), diasNegativos=sum(1 for v in D.values() if v[2] < 0),
                mesesPositivos=sum(1 for v in meses.values() if v > 0), mesesTotales=len(meses),
                anio2026=dict(apuestas=sum(v[0] for v in anio), beneficio=round(sum(v[2] for v in anio)), acierto=round(100 * sum(v[1] for v in anio) / max(1, sum(v[0] for v in anio)), 1)),
                meses={k: round(v) for k, v in sorted(meses.items())}, apuestasMes=dict(sorted(mn.items())),
                ligas={k: [v[0], round(v[1])] for k, v in sorted(ligas.items(), key=lambda kv: -kv[1][0])},
                d={k: [v[0], v[1], round(v[2])] for k, v in D.items()})
R = {"apuesta": STAKE, "prudente": resumen("mP"), "liga": resumen("mL")}
json.dump(R, open(OUT, "w"), ensure_ascii=False)
for k in ("prudente", "liga"):
    v = R[k]
    print(f"{k}: vigilados {v['vigilados']} · gol antes de 1.50 {v['golAntes']} · apuestas {v['apuestas']} · min medio {v['minutoMedio']} · {v['acierto']} % · {v['beneficio']:+d} € ({v['roi']:+.1f} %) · días +{v['diasPositivos']}/−{v['diasNegativos']} · meses +{v['mesesPositivos']}/{v['mesesTotales']} · 2026 {v['anio2026']}")
    print("   ", v["meses"])
