"""Método «habrá gol» generalizado a cualquier minuto y marcador, con validación a ciegas.

Situación = (minuto m, goles ya marcados g). Mercados:
  - «otro gol antes del descanso» (m < 45): ¿llega algún gol entre m y el descanso?
  - «otro gol en el partido»: ¿llega algún gol entre m y el final?
Probabilidad (igual que el método de la 1ª parte): liga + 0,7·(equipos − liga)·min(1, n/40) + 0,2·(racha − histórico),
donde «liga» y «equipos» son el % de veces que, estando en esa misma situación (minuto m con g goles), llegó otro gol,
y racha/histórico es lo mismo en sus últimos 10 partidos frente a todos. Solo datos ANTERIORES a cada partido.
Se apuesta 100 € si la probabilidad ≥ listón, a la cuota que pondría la casa sabiendo lo que pasa en esa liga en esa
situación (con 6 % de margen), y solo si esa cuota está entre 1.40 y 1.60 (donde entra el usuario).
Datos: biblioteca fc.json, partidos con el minuto de TODOS los goles (para el 0-0 de la 1ª parte basta el 1er gol).
Elección: hasta 30/06/2025. Prueba a ciegas: 01/07/2025 en adelante.
Uso: python3 -I goles.py <fc.json> <salida.json>
"""
import json, re, sys, unicodedata
from collections import defaultdict
FC, OUT = sys.argv[1:3]
fc = json.load(open(FC, encoding="utf-8"))
def _n(x): return re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFKD", str(x)).encode("ascii", "ignore").decode().lower()).strip()
CLUB = [f"{_n(fc['ligas'][l]['pais'])}|{_n(n)}" for n, l in fc["equipos"]]
SIT = [("1T", m, g) for m in (10, 12, 15, 20) for g in (0,)] + [("1T", m, 1) for m in (15, 20, 25)] + \
      [("FT", m, g) for m in (45, 55, 60, 65, 70) for g in (0, 1)]
P = []
for p in fc["partidos"]:
    if p[4] is None or p[8] is None: continue
    mins = sorted(int(x) for x in p[8].split(",")) if p[8] else []
    completo = len(mins) == p[6] + p[7]
    g1 = p[4] + p[5]; m1 = mins[:g1]; m2 = mins[g1:] if completo else None
    P.append((p[1], p[0], CLUB[p[2]], CLUB[p[3]], g1, m1, m2, completo, mins))
P.sort()
def estado(x, esc, m, g):
    """¿Está el partido en la situación (m, g)? y ¿llegó otro gol? (None si no se puede saber)"""
    f, li, a, b, g1, m1, m2, completo, mins = x
    if esc == "1T":
        if g == 0:
            if m1 and min(m1) < m: return None
            return (True, g1 > 0)
        if not completo: return None
        antes = [t for t in m1 if t < m]
        if len(antes) != g: return None
        return (True, len(m1) > g)
    if not completo: return None
    if m <= 45:   # al descanso
        if g1 != g: return None
        return (True, len(m2) > 0)
    antes = len(m1) + sum(1 for t in m2 if t < m)
    if antes != g: return None
    return (True, any(t >= m for t in m2))
hist_e = defaultdict(lambda: defaultdict(lambda: [0, 0])); hist_l = defaultdict(lambda: defaultdict(lambda: [0, 0]))
ult = defaultdict(lambda: defaultdict(list))
apuestas = []
for x in P:
    f, li, a, b = x[0], x[1], x[2], x[3]
    for s in SIT:
        e = estado(x, *s)
        if e is None: continue
        ok = e[1]
        L = hist_l[li][s]; A = hist_e[a][s]; Bq = hist_e[b][s]
        if f >= 20230701 and L[0] >= 30 and len(ult[a][s]) >= 5 and len(ult[b][s]) >= 5:
            liga = L[1] / L[0]; n0 = A[0] + Bq[0]; eq = (A[1] + Bq[1]) / n0
            ra, rb = ult[a][s], ult[b][s]
            racha = (sum(ra[-10:]) / len(ra[-10:]) + sum(rb[-10:]) / len(rb[-10:])) / 2; todo = (A[1] / A[0] + Bq[1] / Bq[0]) / 2
            prob = liga + 0.7 * (eq - liga) * min(1, n0 / 40) + 0.2 * (racha - todo)
            apuestas.append((f, s, prob, ok, liga))
        L[0] += 1; L[1] += ok; A[0] += 1; A[1] += ok; Bq[0] += 1; Bq[1] += ok
        ult[a][s].append(ok); ult[b][s].append(ok)
def ev(sel, c=None):
    """c=None: cuota de la casa estimada = 1 / (lo que pasa en esa liga en esa situación × 1,06)."""
    n = len(sel); w = sum(x[3] for x in sel)
    ben = sum(((c or 1 / (x[4] * 1.06)) - 1) * 100 if x[3] else -100 for x in sel)
    return dict(apuestas=n, acierto=round(100 * w / n, 1) if n else None, roi=round(ben / n, 1) if n else None,
                cuotaMedia=round(sum(c or 1 / (x[4] * 1.06) for x in sel) / n, 2) if n else None)
res = {}
for s in SIT:
    k = f"{'antes del descanso' if s[0] == '1T' else 'en el partido'} · min {s[1]} · {s[2]} gol{'es' if s[2] != 1 else ''} ya"
    fila = {}
    for th in (0.0, 0.62, 0.66, 0.70, 0.75):
        # solo cuando la cuota de la casa estaría entre 1.40 y 1.60 (donde entra el usuario)
        rango = lambda x: 1.40 <= 1 / (x[4] * 1.06) <= 1.60
        tr = [x for x in apuestas if x[1] == s and x[2] >= th and x[0] < 20250701 and rango(x)]; te = [x for x in apuestas if x[1] == s and x[2] >= th and x[0] >= 20250701 and rango(x)]
        fila[f"≥{int(th*100)} %"] = dict(entreno=ev(tr), prueba=ev(te))
    res[k] = fila
json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1)
for k, v in res.items():
    print("==", k)
    for th, r in v.items():
        if r["prueba"]["apuestas"] and r["entreno"]["apuestas"]: print(f"   {th:6s} entreno {r['entreno']['apuestas']:5d} ap {r['entreno']['acierto']}% ROI {r['entreno']['roi']:+.1f} | PRUEBA {r['prueba']['apuestas']:5d} ap {r['prueba']['acierto']}% · cuota casa ~{r['prueba']['cuotaMedia']} · ROI {r['prueba']['roi']:+.1f}")
