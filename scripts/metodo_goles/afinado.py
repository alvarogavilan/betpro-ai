"""Afinado del método con cuotas REALES de Bet365 (football-data: más/menos 2.5 antes del partido).
1) Prueba a ciegas del método (misma fórmula que los avisos) sobre todos los partidos de fc.json.
2) Cruce con football-data (22 ligas europeas) -> goles esperados por Bet365 -> cuota en directo de «más de 0.5
   en la 1ª parte» minuto a minuto si sigue 0-0 (curva real de goles por minuto, 6 % de margen).
   El reparto 1ª parte / partido se calibra con 2022-23 a 2024-25 (entreno), nunca con el periodo de prueba.
3) Se busca el filtro (ventaja del método sobre Bet365) con jul-dic 2025 y se comprueba a ciegas en 2026.
Uso: python3 -I afinado.py <fc.json> <carpeta_fd> <salida.json>"""
import csv, glob, json, math, os, re, sys, unicodedata
from collections import defaultdict
FC, FD, OUT = sys.argv[1:4]
fc = json.load(open(FC, encoding="utf-8"))
RESTO = [1, .9912, .9781, .9613, .9439, .9235, .9024, .8814, .8611, .8414, .8202, .8004, .7808, .7583, .7349, .7139, .6936, .6721, .6516, .6298, .6084, .5871,
         .5658, .5448, .5236, .5019, .4824, .4601, .4387, .415, .3928, .3713, .347, .3259, .3017, .2799, .259, .2368, .2141, .1915, .1685, .1467, .1238, .1, .0749, .03, .01]
def _n(x): return re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFKD", str(x)).encode("ascii", "ignore").decode().lower()).strip()
CLUB = [f"{_n(fc['ligas'][l]['pais'])}|{_n(n)}" for n, l in fc["equipos"]]
NOM = [n for n, l in fc["equipos"]]
LG1 = {i: (l.get("pctGol1T") or 0) / 100 for i, l in enumerate(fc["ligas"])}
LNOM = {i: f"{l['pais']} - {l['nombre']}" for i, l in enumerate(fc["ligas"])}
# ---- cuotas Bet365 antes del partido (fecha, local) -> prob. de más de 2.5 sin margen
odds = {}
for f in glob.glob(os.path.join(FD, "*_*.csv")):
    if os.path.basename(f).startswith("new"): continue
    for r in csv.DictReader(open(f, encoding="utf-8-sig", errors="ignore")):
        try:
            o, u = float(r.get("B365>2.5") or r.get("B365C>2.5") or 0), float(r.get("B365<2.5") or r.get("B365C<2.5") or 0)
            d, m, y = r["Date"].split("/"); y = int(y) + (2000 if len(y) == 2 else 0)
        except Exception: continue
        if o > 1 and u > 1: odds[(y * 10000 + int(m) * 100 + int(d), r["HomeTeam"])] = (1 / o) / (1 / o + 1 / u)
def lam_total(p_over):
    lo, hi = 0.2, 7.0
    for _ in range(50):
        mid = (lo + hi) / 2; p = 1 - math.exp(-mid) * (1 + mid + mid * mid / 2)
        lo, hi = (mid, hi) if p < p_over else (lo, mid)
    return (lo + hi) / 2
# ---- recorrido a ciegas
P = []
for p in fc["partidos"]:
    if p[4] is None or p[8] is None: continue
    mins = sorted(int(x) for x in p[8].split(",")) if p[8] else []
    P.append((p[1], p[0], p[2], p[3], p[4] + p[5], mins))
P.sort()
M0 = 12
hl = defaultdict(lambda: [0, 0]); he = defaultdict(lambda: [0, 0]); ult = defaultdict(list)
casos = []; calib = []
for f, li, ia, ib, g1, mins in P:
    a, b = CLUB[ia], CLUB[ib]; m1 = mins[:g1]
    po = odds.get((f, NOM[ia]))
    if po is not None and f < 20250701: calib.append((lam_total(po), g1 > 0))
    if m1 and m1[0] < M0: 
        continue
    e = g1 > 0
    L, A, B = hl[li], he[a], he[b]
    if f >= 20250701 and L[0] >= 30 and len(ult[a]) >= 5 and len(ult[b]) >= 5:
        liga = L[1] / L[0]; n0 = A[0] + B[0]; eq = (A[1] + B[1]) / n0
        ra, rb = ult[a][-10:], ult[b][-10:]
        racha = (sum(ra) / len(ra) + sum(rb) / len(rb)) / 2; todo = (A[1] / A[0] + B[1] / B[0]) / 2
        prob = liga + 0.7 * (eq - liga) * min(1, n0 / 40) + 0.2 * (racha - todo)
        casos.append(dict(f=f, li=li, prob=prob, liga=liga, m1=m1, po=po))
    L[0] += 1; L[1] += e; A[0] += 1; A[1] += e; B[0] += 1; B[1] += e
    ult[a].append(e); ult[b].append(e)
# ---- calibrar fracción de goles esperados que caen en la 1ª parte (solo entreno, antes de jul 2025)
lo, hi = 0.2, 0.7
for _ in range(40):
    k = (lo + hi) / 2; pred = sum(1 - math.exp(-k * l) for l, _ in calib) / len(calib)
    real = sum(e for _, e in calib) / len(calib)
    lo, hi = (k, hi) if pred < real else (lo, k)
K = (lo + hi) / 2
print(f"cruce con Bet365: {len(calib)} partidos de entreno · fracción 1ª parte K = {K:.3f}")
def p_desde12(lam1, m):  # prob. de gol en la 1ª parte desde el minuto m (con 0-0)
    return 1 - math.exp(-lam1 * RESTO[m])
def entrada(lam1):
    for m in range(M0, 41):
        if 1 / (p_desde12(lam1, m) * 1.06) >= 1.5: return m
    return None
con = [c for c in casos if c["po"] is not None]
for c in con:
    c["lam1"] = K * lam_total(c["po"]); c["mE"] = entrada(c["lam1"])
    c["pm12"] = p_desde12(c["lam1"], M0)                     # lo que cree Bet365 en el minuto 12
def eval_(sel, clave="mE"):
    n = w = 0; ben = 0.0; dias = defaultdict(lambda: [0, 0, 0.0])
    for c in sel:
        m = c[clave]
        if m is None or (c["m1"] and c["m1"][0] < m): continue
        ok = bool(c["m1"]); n += 1; w += ok; g = 10 if ok else -20; ben += g
        k = f"{str(c['f'])[:4]}-{str(c['f'])[4:6]}-{str(c['f'])[6:]}"; d = dias[k]; d[0] += 1; d[1] += ok; d[2] += g
    return dict(apuestas=n, acierto=round(100 * w / n, 1) if n else None, beneficio=round(ben), roi=round(100 * ben / (20 * n), 1) if n else None), dias
H2, T = (lambda c: c["f"] < 20260101), (lambda c: c["f"] >= 20260101)
res = {"K": K, "cruzados": len(con)}
print(f"partidos del periodo de prueba con cuota Bet365: {len(con)}")
filas = []
def linea(nombre, filtro):
    a, _ = eval_([c for c in con if H2(c) and filtro(c)]); b, _ = eval_([c for c in con if T(c) and filtro(c)])
    print(f"{nombre:55s} | jul-dic 2025: {a['apuestas']:5d} ap {a['acierto']} % {a['roi']:+} % | 2026: {b['apuestas']:5d} ap {b['acierto']} % {b['roi']:+} %")
    filas.append(dict(nombre=nombre, h2=a, t=b))
linea("Todos (solo cuota 1.50, sin método)", lambda c: True)
linea("Regla actual: método ≥ 66 % y liga apta", lambda c: c["prob"] >= .66 and LG1[c["li"]] >= .74)
linea("Método ≥ 66 % (cualquier liga)", lambda c: c["prob"] >= .66)
for d in (0.0, 0.03, 0.05, 0.08, 0.10, 0.12):
    linea(f"Método supera a Bet365 en ≥ {int(d*100)} puntos (min 12)", lambda c, d=d: c["prob"] - c["pm12"] >= d)
for d in (0.05, 0.08, 0.10):
    linea(f"… y además liga apta", lambda c, d=d: c["prob"] - c["pm12"] >= d and LG1[c["li"]] >= .74)
res["filas"] = filas
json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1)
