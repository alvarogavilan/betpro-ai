"""Selección de ligas y equipos de garantía para el gol en la 1ª parte (0-0 en el minuto 12).
Tres periodos para no hacer trampa: (1) 07/2023-06/2024 elige la lista de ligas, (2) 07/2024-06/2025 elige los filtros,
(3) 07/2025-hoy es la prueba a ciegas final. Valoración a cuota 1.44 (regla: solo entrar a 1.44 o más) y a 1.50.
Uso: python3 -I seleccion.py <fc.json> <salida.json>"""
import json, re, sys, unicodedata, itertools
from collections import defaultdict
FC, OUT = sys.argv[1:3]
fc = json.load(open(FC, encoding="utf-8"))
def _n(x): return re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFKD", str(x)).encode("ascii", "ignore").decode().lower()).strip()
CLUB = [f"{_n(fc['ligas'][l]['pais'])}|{_n(n)}" for n, l in fc["equipos"]]
NOMBRE = {CLUB[i]: n for i, (n, l) in enumerate(fc["equipos"])}
LG1 = {i: (l.get("pctGol1T") or 0) / 100 for i, l in enumerate(fc["ligas"])}
LNOM = {i: f"{l['pais']} · {l['nombre']}" for i, l in enumerate(fc["ligas"])}
P = []
for p in fc["partidos"]:
    if p[4] is None or p[8] is None: continue
    mins = sorted(int(x) for x in p[8].split(",")) if p[8] else []
    g1 = p[4] + p[5]
    if g1 and mins[:1] and mins[0] < 12: continue          # no llega 0-0 al minuto 12
    P.append((p[1], p[0], CLUB[p[2]], CLUB[p[3]], g1 > 0))
P.sort()
hl = defaultdict(lambda: [0, 0]); he = defaultdict(lambda: [0, 0]); ult = defaultdict(list); C = []
for f, li, a, b, ok in P:
    L, A, B = hl[li], he[a], he[b]
    if f >= 20230701 and L[0] >= 30 and len(ult[a]) >= 5 and len(ult[b]) >= 5:
        liga = L[1] / L[0]; n0 = A[0] + B[0]; eq = (A[1] + B[1]) / n0
        ra, rb = ult[a][-10:], ult[b][-10:]
        racha = (sum(ra) / len(ra) + sum(rb) / len(rb)) / 2
        prob = liga + 0.7 * (eq - liga) * min(1, n0 / 40) + 0.2 * (racha - (A[1] / A[0] + B[1] / B[0]) / 2)
        C.append(dict(f=f, li=li, a=a, b=b, ok=ok, prob=prob, lg1=LG1[li], ea=A[1] / A[0], eb=B[1] / B[0], na=A[0], nb=B[0],
                      ra=sum(ra) / len(ra), rb=sum(rb) / len(rb)))
    L[0] += 1; L[1] += ok; A[0] += 1; A[1] += ok; B[0] += 1; B[1] += ok; ult[a].append(ok); ult[b].append(ok)
per = lambda c: 1 if c["f"] < 20240701 else 2 if c["f"] < 20250701 else 3
def ev(sel, q=1.44):
    n = len(sel)
    if not n: return dict(apuestas=0)
    dias = defaultdict(float); meses = defaultdict(float); ben = 0
    for c in sel:
        g = (q - 1) * 100 if c["ok"] else -100; ben += g; dias[c["f"]] += g; meses[c["f"] // 100] += g
    w = sum(c["ok"] for c in sel)
    return dict(apuestas=n, porDia=round(n / len(dias), 1), acierto=round(100 * w / n, 1), beneficio=round(ben), roi=round(ben / n, 1),
                diasVerdes=round(100 * sum(v > 0 for v in dias.values()) / len(dias)), mesesVerdes=f"{sum(v > 0 for v in meses.values())}/{len(meses)}")
base = lambda c: c["prob"] >= 0.66 and c["lg1"] >= 0.74
# acierto de cada liga con la regla base, en el periodo 1 (y 1+2 para la lista final)
def stats_liga(periodos):
    s = defaultdict(lambda: [0, 0])
    for c in C:
        if per(c) in periodos and base(c): s[c["li"]][0] += 1; s[c["li"]][1] += c["ok"]
    return s
S1 = stats_liga({1})
mejor = None; tabla = []
for (lmin, nmin, pmin, emin, rmin) in itertools.product((0, 0.72, 0.75, 0.78), (15, 30), (0.66, 0.70, 0.74), (0, 0.65, 0.70, 0.75), (0, 0.6, 0.7)):
    ok_liga = lambda c, S: lmin == 0 or (S[c["li"]][0] >= nmin and S[c["li"]][1] / S[c["li"]][0] >= lmin)
    filtro = lambda c, S: c["lg1"] >= 0.74 and c["prob"] >= pmin and ok_liga(c, S) and min(c["ea"], c["eb"]) >= emin and min(c["ra"], c["rb"]) >= rmin
    v = ev([c for c in C if per(c) == 2 and filtro(c, S1)])
    if v["apuestas"] < 250: continue
    tabla.append(((lmin, nmin, pmin, emin, rmin), v))
    if mejor is None or v["roi"] > mejor[1]["roi"]: mejor = ((lmin, nmin, pmin, emin, rmin), v)
(lmin, nmin, pmin, emin, rmin), v2 = mejor
S12 = stats_liga({1, 2})          # para la prueba final la lista de ligas se rehace con todo lo anterior a 07/2025
ok_liga = lambda c, S: lmin == 0 or (S[c["li"]][0] >= nmin and S[c["li"]][1] / S[c["li"]][0] >= lmin)
filtro = lambda c, S: c["lg1"] >= 0.74 and c["prob"] >= pmin and ok_liga(c, S) and min(c["ea"], c["eb"]) >= emin and min(c["ra"], c["rb"]) >= rmin
t3 = [c for c in C if per(c) == 3 and filtro(c, S12)]; b3 = [c for c in C if per(c) == 3 and base(c)]
R = dict(filtros=dict(ligaAciertoMin=lmin, ligaApuestasMin=nmin, probMin=pmin, cadaEquipoMin=emin, rachaCadaEquipoMin=rmin),
         eleccionPeriodo2=v2, pruebaFinal_144=ev(t3), pruebaFinal_150=ev(t3, 1.50), pruebaFinal_140=ev(t3, 1.40),
         metodoActual_144=ev(b3), metodoActual_150=ev(b3, 1.50),
         periodo1_144=ev([c for c in C if per(c) == 1 and filtro(c, S1)]), top10=sorted(tabla, key=lambda t: -t[1]["roi"])[:10])
# lista final de ligas de garantía con TODO el historial (para la app y los avisos)
SALL = stats_liga({1, 2, 3})
R["ligasGarantia"] = sorted([dict(liga=LNOM[li], codigo=fc["ligas"][li].get("codigo"), apuestas=n, acierto=round(100 * w / n, 1))
                             for li, (n, w) in SALL.items() if n >= nmin and (lmin == 0 or w / n >= lmin)], key=lambda x: -x["acierto"])
R["ligasFuera"] = sorted([dict(liga=LNOM[li], apuestas=n, acierto=round(100 * w / n, 1)) for li, (n, w) in SALL.items()
                          if n >= nmin and lmin and w / n < lmin], key=lambda x: x["acierto"])
json.dump(R, open(OUT, "w"), ensure_ascii=False, indent=1)
print("FILTROS", R["filtros"]); print("elección (periodo 2)", v2); print("periodo 1", R["periodo1_144"])
print("PRUEBA FINAL a 1.40", R["pruebaFinal_140"]); print("PRUEBA FINAL a 1.44", R["pruebaFinal_144"]); print("PRUEBA FINAL a 1.50", R["pruebaFinal_150"])
print("método actual a 1.44", R["metodoActual_144"])
print("TOP10"); [print(" ", k, x) for k, x in R["top10"]]
print("ligas garantía", len(R["ligasGarantia"]), "fuera", len(R["ligasFuera"]))
