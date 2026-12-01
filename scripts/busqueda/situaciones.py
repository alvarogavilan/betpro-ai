"""Situaciones en directo: con g goles en el minuto m, ¿cuántas veces hay otro gol antes del descanso?
Biblioteca completa (fc.json: 207.000 partidos, 244 ligas, minuto de cada gol). Además, para las 22 ligas con cuota de
Bet365 antes del partido, se compara con lo que daría un mercado que solo usara la cuota previa (sin mirar el marcador):
si los goles tempranos suben la probabilidad MÁS de lo que dice la cuota previa, ahí puede haber valor.
Uso: python3 situaciones.py <fc.json> <carpeta_fd> <salida.json>"""
import json, sys, csv, glob, os, math
from collections import defaultdict
FC, FD, OUT = sys.argv[1:4]
fc = json.load(open(FC, encoding="utf-8"))
RESTO = [1, .9912, .9781, .9613, .9439, .9235, .9024, .8814, .8611, .8414, .8202, .8004, .7808, .7583, .7349, .7139, .6936, .6721, .6516, .6298, .6084, .5871,
         .5658, .5448, .5236, .5019, .4824, .4601, .4387, .415, .3928, .3713, .347, .3259, .3017, .2799, .259, .2368, .2141, .1915, .1685, .1467, .1238, .1, .0749, .03, .01]
NOM = [n for n, l in fc["equipos"]]
odds = {}
for fn in glob.glob(os.path.join(FD, "*_*.csv")):
    if os.path.basename(fn).startswith("new"): continue
    for r in csv.DictReader(open(fn, encoding="utf-8-sig", errors="ignore")):
        try:
            d, m, y = r["Date"].split("/"); y = int(y) + (2000 if len(y) == 2 else 0)
            o, u = float(r.get("B365C>2.5") or r["B365>2.5"]), float(r.get("B365C<2.5") or r["B365<2.5"])
            odds[(y * 10000 + int(m) * 100 + int(d), r["HomeTeam"])] = (1 / o) / (1 / o + 1 / u)
        except Exception: pass
def lam(p):
    lo, hi = .2, 7.
    for _ in range(40):
        mid = (lo + hi) / 2; q = 1 - math.exp(-mid) * (1 + mid + mid * mid / 2); lo, hi = (mid, hi) if q < p else (lo, mid)
    return (lo + hi) / 2
MINS = [8, 10, 12, 14, 16, 18, 20, 22, 25, 28, 30, 33, 35]
T = defaultdict(lambda: [0, 0]); TL = defaultdict(lambda: [0, 0]); TM = defaultdict(lambda: [0, 0, 0.0])
cal = []
for p in fc["partidos"]:
    if p[4] is None or p[8] is None: continue
    g1 = p[4] + p[5]; mins = sorted(int(x) for x in p[8].split(",")) if p[8] else []
    m1 = mins[:g1]
    if len(m1) != g1: continue
    po = odds.get((p[1], NOM[p[2]]))
    for m in MINS:
        g = sum(1 for x in m1 if x < m); mas = sum(1 for x in m1 if x >= m) > 0
        k = (m, min(g, 4)); T[k][0] += 1; T[k][1] += mas
        TL[(p[0],) + k][0] += 1; TL[(p[0],) + k][1] += mas
        if po is not None: TM[k][0] += 1; TM[k][1] += mas; cal.append((m, g, lam(po) if m == 12 else None, mas))
        if po is not None: TM[k][2] += lam(po)
# fracción de goles esperados en la 1ª parte (con 0 goles en el minuto 0) para el mercado «sin marcador»
lams = [l for (m, g, l, y) in cal if m == 12]
K = 0.45
res = {"general": {}, "frente_cuota_previa": {}, "mejores_ligas": {}}
print("Probabilidad de OTRO gol antes del descanso (toda la biblioteca)")
print("min  " + "".join(f"{f'{g} goles':>16s}" for g in range(5)))
for m in MINS:
    fila = []
    for g in range(5):
        n, y = T[(m, g)]
        res["general"][f"{m}|{g}"] = dict(n=n, pct=round(100 * y / max(1, n), 1), cuota_justa=round(n / max(1, y), 2))
        fila.append(f"{100*y/max(1,n):5.1f} % ({n:6d})" if n >= 200 else f"{'—':>15s}")
    print(f"{m:3d}  " + " ".join(fila))
print("\nFrente a lo que daría la cuota previa de Bet365 sin mirar el marcador (22 ligas):")
for m in (12, 14, 16, 20, 25):
    for g in range(4):
        n, y, sl = TM[(m, g)]
        if n < 200: continue
        esperado = 1 - math.exp(-K * (sl / n) * RESTO[m])
        res["frente_cuota_previa"][f"{m}|{g}"] = dict(n=n, real=round(100 * y / n, 1), cuota_previa=round(100 * esperado, 1))
        print(f"  min {m:2d} con {g} goles: real {100*y/n:5.1f} % · la cuota previa decía {100*esperado:5.1f} % · diferencia {100*y/n-100*esperado:+5.1f} ({n} casos)")
# ligas donde más pasa: 2+ goles en el minuto 14-20 → otro gol
print("\nLigas con más «otro gol» tras 2 goles en el minuto 16 (mín. 60 casos):")
filas = []
for (li, m, g), (n, y) in TL.items():
    if m == 16 and g >= 2 and n >= 60: filas.append((y / n, n, li))
for pct, n, li in sorted(filas, reverse=True)[:12]:
    L = fc["ligas"][li]; res["mejores_ligas"][f"{L['pais']} - {L['nombre']}"] = dict(n=n, pct=round(100 * pct, 1))
    print(f"  {L['pais']} - {L['nombre']}: {100*pct:.1f} % ({n})")
json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1)
