"""Comparativa exhaustiva: método solo «gol en la 1ª parte» frente a añadir «goles en el partido» (cualquier minuto y
marcador), y efecto de tener más ligas. Todo a ciegas: listón y filtro de liga se eligen SOLO con 07/2023-06/2025 y se
prueban en 07/2025-hoy. Cada situación se valora a la cuota estimada de la casa (1/(liga·1,06)) y con la misma ventaja de
cuota que tiene la regla «solo a 1.44 o más» en la 1ª parte (1.44/1.38 = +4,3 %). Una apuesta por partido en carteras.
Uso: python3 -I comparar.py <fc.json> <salida.json>"""
import json, re, sys, unicodedata, random
from collections import defaultdict
FC, OUT = sys.argv[1:3]
fc = json.load(open(FC, encoding="utf-8"))
def _n(x): return re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFKD", str(x)).encode("ascii", "ignore").decode().lower()).strip()
LG1 = {i: (l.get("pctGol1T") or 0) / 100 for i, l in enumerate(fc["ligas"])}
CLUB = [f"{_n(fc['ligas'][l]['pais'])}|{_n(n)}" for n, l in fc["equipos"]]
SIT = [("1T", m, 0) for m in (10, 12, 15, 20)] + [("1T", m, 1) for m in (15, 20, 25)] + \
      [("FT", m, g) for m in (46, 55, 60, 65, 70, 75) for g in (0, 1, 2)]
NOM = lambda s: f"{'gol antes del descanso' if s[0]=='1T' else 'gol en lo que queda'} · min {s[1]} · {'0-0' if s[2]==0 else str(s[2])+' gol'+('es' if s[2]>1 else '')}"
P = []
for p in fc["partidos"]:
    if p[4] is None or p[8] is None: continue
    mins = sorted(int(x) for x in p[8].split(",")) if p[8] else []
    completo = len(mins) == p[6] + p[7]; g1 = p[4] + p[5]
    P.append((p[1], p[0], CLUB[p[2]], CLUB[p[3]], g1, mins[:g1], mins[g1:] if completo else None, completo))
P.sort()
def estado(x, esc, m, g):
    f, li, a, b, g1, m1, m2, completo = x
    if esc == "1T":
        if g == 0: return None if (m1 and m1[0] < m) else (g1 > 0)
        if not completo or sum(1 for t in m1 if t < m) != g: return None
        return len(m1) > g
    if not completo: return None
    if m <= 46: return None if g1 != g else len(m2) > 0
    antes = len(m1) + sum(1 for t in m2 if t < m)
    return None if antes != g else any(t >= m for t in m2)
hl = defaultdict(lambda: [0, 0]); he = defaultdict(lambda: [0, 0]); ult = defaultdict(list)
C = []
for ix, x in enumerate(P):
    f, li, a, b = x[0], x[1], x[2], x[3]
    for s in SIT:
        e = estado(x, *s)
        if e is None: continue
        L, A, B = hl[(li, s)], he[(a, s)], he[(b, s)]
        if f >= 20230701 and L[0] >= 30 and len(ult[(a, s)]) >= 5 and len(ult[(b, s)]) >= 5:
            liga = L[1] / L[0]; n0 = A[0] + B[0]; eq = (A[1] + B[1]) / n0
            ra, rb = ult[(a, s)][-10:], ult[(b, s)][-10:]
            prob = liga + 0.7 * (eq - liga) * min(1, n0 / 40) + 0.2 * ((sum(ra)/len(ra) + sum(rb)/len(rb)) / 2 - (A[1]/A[0] + B[1]/B[0]) / 2)
            casa = 1 / (liga * 1.06)
            if 1.20 <= casa <= 2.20: C.append(dict(id=ix, f=f, li=li, s=s, prob=prob, ok=e, casa=casa, liga=liga, lg1=LG1[li]))
        L[0] += 1; L[1] += e; A[0] += 1; A[1] += e; B[0] += 1; B[1] += e
        ult[(a, s)].append(e); ult[(b, s)].append(e)
VENT = 1.44 / 1.38
def ev(sel, mult):
    n = len(sel)
    if not n: return None
    dias = defaultdict(float); meses = defaultdict(float); ben = 0
    for c in sel:
        g = (c["casa"] * mult - 1) * 100 if c["ok"] else -100; ben += g; dias[c["f"]] += g; meses[c["f"] // 100] += g
    nd = len(dias)
    return dict(apuestas=n, porDia=round(n / nd, 1), acierto=round(100 * sum(c["ok"] for c in sel) / n, 1), cuota=round(sum(c["casa"] for c in sel) / n * mult, 2),
                beneficio=round(ben), roi=round(ben / n, 1), diasVerdes=round(100 * sum(v > 0 for v in dias.values()) / nd), mesesVerdes=f"{sum(v > 0 for v in meses.values())}/{len(meses)}")
TR = lambda c: c["f"] < 20250701; TE = lambda c: c["f"] >= 20250701
porS = defaultdict(list)
for c in C: porS[c["s"]].append(c)
elegidas = {}; R = {"situaciones": {}}
for s, cs in porS.items():
    mejor = None
    for th in (0.60, 0.63, 0.66, 0.70, 0.75, 0.80):
        for lf in (0.0, 0.70, 0.74, 0.78):
            tr = [c for c in cs if TR(c) and c["prob"] >= th and c["lg1"] >= lf]
            if len(tr) < 200: continue
            r = ev(tr, VENT)
            if mejor is None or r["roi"] > mejor[0]["roi"]: mejor = (r, th, lf)
    if not mejor: continue
    r, th, lf = mejor
    te = [c for c in cs if TE(c) and c["prob"] >= th and c["lg1"] >= lf]
    elegidas[s] = (th, lf, r["roi"])
    R["situaciones"][NOM(s)] = dict(liston=th, ligaMin=lf, entreno=r, pruebaCasa=ev(te, 1), pruebaVentaja=ev(te, VENT))
def cartera(sits, mult):
    sel = [c for c in C if TE(c) and c["s"] in sits and c["prob"] >= elegidas[c["s"]][0] and c["lg1"] >= elegidas[c["s"]][1]]
    vistos = set(); out = []
    for c in sorted(sel, key=lambda c: (c["f"], c["id"], c["s"][0] == "FT", c["s"][1])):
        if c["id"] in vistos: continue
        vistos.add(c["id"]); out.append(c)
    return out
uno = [s for s in elegidas if s == ("1T", 12, 0)]
buenas_1t = [s for s, v in elegidas.items() if s[0] == "1T" and v[2] > 0]
buenas_todo = [s for s, v in elegidas.items() if v[2] > 0]
R["carteras"] = {}
for nombre, sits in (("1 · Solo 1ª parte, 0-0 min 12 (el método actual)", uno), ("2 · Toda la 1ª parte (lo que fue positivo en el entreno)", buenas_1t),
                     ("3 · 1ª parte + goles en el partido (lo positivo en el entreno)", buenas_todo), ("4 · Solo goles en el partido", [s for s in buenas_todo if s[0] == "FT"])):
    sel = cartera(sits, 1)
    R["carteras"][nombre] = dict(situaciones=[NOM(s) for s in sits], casa=ev(sel, 1), ventaja=ev(sel, VENT))
# más ligas: ¿la rentabilidad aguanta en ligas con pocos datos (las que se añaden ahora) y cuánto crecen las apuestas?
sel = cartera(uno, 1); nl = defaultdict(int)
for p in fc["partidos"]: nl[p[0]] += 1
med = sorted(nl.values())[len(nl) // 2]
R["ligas"] = dict(ligasConDatos1T=len({c["li"] for c in C if c["s"] == ("1T", 12, 0)}), ligasConApuestas=len({c["li"] for c in sel}),
    ligasGrandes=ev([c for c in sel if nl[c["li"]] >= med], VENT), ligasPequenas=ev([c for c in sel if nl[c["li"]] < med], VENT))
random.seed(1); ls = sorted({c["li"] for c in sel}); curva = {}
for frac in (0.25, 0.5, 0.75, 1.0):
    rs = []
    for _ in range(20):
        sub = set(random.sample(ls, max(1, int(len(ls) * frac)))); rs.append(ev([c for c in sel if c["li"] in sub], VENT))
    curva[f"{int(frac*100)} % de las ligas"] = dict(porDia=round(sum(r["porDia"] for r in rs) / 20, 1), roi=round(sum(r["roi"] for r in rs) / 20, 1),
        diasVerdes=round(sum(r["diasVerdes"] for r in rs) / 20), beneficio=round(sum(r["beneficio"] for r in rs) / 20))
R["ligas"]["curva"] = curva
json.dump(R, open(OUT, "w"), ensure_ascii=False, indent=1)
print("SITUACIONES (listón elegido en entreno → prueba a ciegas)")
for k, v in R["situaciones"].items():
    a, b = v["pruebaCasa"], v["pruebaVentaja"]
    if a: print(f" {k:45s} ≥{int(v['liston']*100)}% liga≥{int(v['ligaMin']*100)} | entreno {v['entreno']['roi']:+.1f}% | prueba {a['apuestas']:5d} ap {a['porDia']}/d {a['acierto']}% cuota {a['cuota']} casa {a['roi']:+.1f}% · con ventaja {b['roi']:+.1f}% días {b['diasVerdes']}% meses {b['mesesVerdes']}")
print("CARTERAS")
for k, v in R["carteras"].items(): print(" ", k, "| casa", v["casa"], "| ventaja", v["ventaja"])
print("LIGAS", json.dumps(R["ligas"], ensure_ascii=False))
# El método tal y como está (66 %, liga ≥ 74 %) y combinado con la mejor situación nueva (0-0 al descanso)
def fija(conf, mult):
    sel = [c for c in C if TE(c) and c["s"] in conf and c["prob"] >= conf[c["s"]][0] and c["lg1"] >= conf[c["s"]][1]]
    vistos = set(); out = []
    for c in sorted(sel, key=lambda c: (c["f"], c["id"], c["s"][0] == "FT", c["s"][1])):
        if c["id"] in vistos: continue
        vistos.add(c["id"]); out.append(c)
    return ev(out, mult), ev([c for c in out if not TE(c)] or [c for c in C if TR(c) and c["s"] in conf and c["prob"] >= conf[c["s"]][0] and c["lg1"] >= conf[c["s"]][1]], mult)
R["actual"] = {}
for nombre, conf in (("A · método actual (0-0 min 12, ≥66 %, liga ≥74 %)", {("1T", 12, 0): (0.66, 0.74)}),
                     ("D · solo 0-0 al descanso (≥75 %)", {("FT", 46, 0): (0.75, 0)}),
                     ("A + D · método actual + 0-0 al descanso", {("1T", 12, 0): (0.66, 0.74), ("FT", 46, 0): (0.75, 0)}),
                     ("A + D + 2 goles al descanso", {("1T", 12, 0): (0.66, 0.74), ("FT", 46, 0): (0.75, 0), ("FT", 46, 2): (0.60, 0)})):
    te_c, tr_c = fija(conf, 1); te_v, tr_v = fija(conf, VENT)
    R["actual"][nombre] = dict(entrenoVentaja=tr_v, pruebaCasa=te_c, pruebaVentaja=te_v)
    print(nombre, "\n   entreno(ventaja)", tr_v, "\n   prueba casa", te_c, "\n   prueba ventaja", te_v)
json.dump(R, open(OUT, "w"), ensure_ascii=False, indent=1)
