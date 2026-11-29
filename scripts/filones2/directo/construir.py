"""Construye casos en directo (situación, evento) con probabilidad estimada solo con partidos ANTERIORES.
Uso: python3 -I construir.py <fc.json> <salida.pkl>"""
import json, re, sys, unicodedata, pickle
from collections import defaultdict, deque
FC, OUT = sys.argv[1:3]
fc = json.load(open(FC, encoding="utf-8"))
def _n(x): return re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFKD", str(x)).encode("ascii", "ignore").decode().lower()).strip()
CLUB = [f"{_n(fc['ligas'][l]['pais'])}|{_n(n)}" for n, l in fc["equipos"]]
P = []; vistos = set(); dup = 0
for p in fc["partidos"]:
    if p[4] is None or p[6] is None: continue
    a, b = CLUB[p[2]], CLUB[p[3]]
    k = (p[1], a, b)
    if k in vistos: dup += 1; continue
    vistos.add(k)
    mins = None
    if p[8] is not None:
        mm = sorted(int(x) for x in p[8].split(",")) if p[8] else []
        if len(mm) == p[6] + p[7] and (not mm or mm[-1] <= 100): mins = mm
    if p[4] > p[6] or p[5] > p[7]: continue  # imposible
    P.append((p[1], p[0], a, b, p[4], p[5], p[6], p[7], mins))
P.sort(key=lambda x: x[0])
print("partidos", len(P), "duplicados", dup, file=sys.stderr)

# ---- situaciones y eventos. Cada evento: (nombre, valor, perspectiva) perspectiva: 'S' simétrico; ('sc', w) gol local en ventana w; ('ca', w) gol visitante
def situaciones(x):
    f, li, a, b, h1, a1, h, aw, mins = x
    t1, t = h1 + a1, h + aw
    out = []
    g2h, g2a = h - h1, aw - a1
    # descanso (solo necesita marcador al descanso)
    if h1 <= 2 and a1 <= 2:
        ev = {"G2": (g2h + g2a) > 0, "O15_2": (g2h + g2a) >= 2, "HS2": g2h > 0, "AS2": g2a > 0}
        if not (h1 > 0 and a1 > 0): ev["BTTS"] = h > 0 and aw > 0
        if t1 < 3: ev["O25"] = t >= 3
        if t1 >= 1: ev["MAS2"] = (g2h + g2a) > t1
        if t1 < 2: ev["O15"] = t >= 2
        out.append((f"HT{h1}-{a1}", ev))
    if mins is not None:
        m1 = mins[:t1]
        for m in (12, 20, 25, 30, 35):
            if m1 and m1[0] < m: continue
            ev = {"G1r": t1 > 0, "HS1": h1 > 0, "AS1": a1 > 0, "BTTS": h > 0 and aw > 0, "O15": t >= 2, "O25": t >= 3}
            if m >= 25: ev.update({"GM": t > 0, "HSM": h > 0, "ASM": aw > 0})
            out.append((f"Z{m}", ev))
        for m in (55, 60, 65, 70, 75, 80):
            g = sum(1 for z in mins if z < m)
            if g > 3: continue
            ev = {"GL": any(z >= m for z in mins), "GL2": sum(1 for z in mins if z >= m) >= 2}
            if g == 0: ev.update({"HSM": h > 0, "ASM": aw > 0})
            out.append((f"T{m}g{g}", ev))
    return out
# análogo general (todas las situaciones) para cada evento
def generales(x):
    f, li, a, b, h1, a1, h, aw, mins = x
    t1, t = h1 + a1, h + aw; g2h, g2a = h - h1, aw - a1
    ev = {"G1": t1 > 0, "G2": g2h + g2a > 0, "O15_2": g2h + g2a >= 2, "BTTS": h > 0 and aw > 0, "O15": t >= 2, "O25": t >= 3,
          "MAS2": g2h + g2a > t1, "GM": t > 0,
          "HS1": h1 > 0, "AS1": a1 > 0, "HS2": g2h > 0, "AS2": g2a > 0, "HSM": h > 0, "ASM": aw > 0}
    if mins is not None:
        for m in (55, 60, 65, 70, 75, 80): ev[f"L{m}"] = any(z >= m for z in mins)
    return ev
ANALOGO = {"G1r": "G1", "GM": "GM", "G2": "G2", "O15_2": "O15_2", "BTTS": "BTTS", "O15": "O15", "O25": "O25", "MAS2": "MAS2",
           "HS1": "HS1", "AS1": "AS1", "HS2": "HS2", "AS2": "AS2", "HSM": "HSM", "ASM": "ASM"}
LADO = {"HS1": ("sc", "1"), "AS1": ("ca", "1"), "HS2": ("sc", "2"), "AS2": ("ca", "2"), "HSM": ("sc", "M"), "ASM": ("ca", "M")}
OPU = {"HS1": "AS1", "AS1": "HS1", "HS2": "AS2", "AS2": "HS2", "HSM": "ASM", "ASM": "HSM"}

class R:
    __slots__ = ("n", "s", "u")
    def __init__(s): s.n = 0; s.s = 0; s.u = deque(maxlen=10)
    def add(s, v): s.n += 1; s.s += v; s.u.append(v)
REC = defaultdict(R)
casos = []
PEND = []; FACT = None
class _Buf:
    def __getitem__(s, k): return _Add(k)
class _Add:
    __slots__=('k',)
    def __init__(s,k): s.k=k
    def add(s,v): PEND.append((s.k,v))
BUF = _Buf()
def tasa(r): return r.s / r.n if r.n else None
for ix, x in enumerate(P):
    f, li, a, b = x[0], x[1], x[2], x[3]
    if f != FACT:
        for k, v in PEND: REC[k].add(v)
        PEND.clear(); FACT = f
    sits = situaciones(x); gen = generales(x)
    for sname, ev in sits:
        for e, v in ev.items():
            if e == "GL" or e == "GL2":
                an = (f"L{sname[1:3]}" if e == "GL" else None)
            else: an = ANALOGO.get(e)
            L = REC[("L", li, sname, e)]
            if f >= 20230701 and L.n >= 30:
                lig = L.s / L.n
                if e in LADO:
                    w = LADO[e][1]; loc = LADO[e][0] == "sc"
                    # club local: marca (si evento local) o encaja ; club visitante: encaja o marca
                    ka = ("C", a, sname, ("m" if loc else "e") + w); kb = ("C", b, sname, ("e" if loc else "m") + w)
                    Lp = REC[("LP", li, sname, "m" + w)]
                    base = tasa(Lp) if Lp.n else lig
                    gka = ("G", a, ("m" if loc else "e") + w); gkb = ("G", b, ("e" if loc else "m") + w)
                    gl = REC[("GLP", li, "m" + w)]
                    gbase = tasa(gl)
                    sa = ("GS", a, "H", e); sb = ("GS", b, "A", e); sl = REC[("GL", li, e)]
                else:
                    ka = ("C", a, sname, e); kb = ("C", b, sname, e); base = lig
                    gka = ("G", a, an) if an else None; gkb = ("G", b, an) if an else None
                    gl = REC[("GLA", li, an)] if an else None; gbase = tasa(gl) if gl else None
                    sa = ("GS", a, "H", an) if an else None; sb = ("GS", b, "A", an) if an else None; sl = REC[("GL", li, an)] if an else None
                A, B = REC[ka], REC[kb]
                p1 = p2 = p3 = None
                if A.n >= 5 and B.n >= 5:
                    n0 = A.n + B.n; eq = (A.s + B.s) / n0
                    racha = (sum(A.u) / len(A.u) + sum(B.u) / len(B.u)) / 2; todo = (A.s / A.n + B.s / B.n) / 2
                    p1 = lig + 0.7 * (eq - base) * min(1, n0 / 40) + 0.2 * (racha - todo)
                if gka and gbase is not None:
                    GA, GB = REC[gka], REC[gkb]
                    if GA.n >= 8 and GB.n >= 8 and gl.n >= 50:
                        n0 = GA.n + GB.n; eq = (GA.s + GB.s) / n0
                        racha = (sum(GA.u) / len(GA.u) + sum(GB.u) / len(GB.u)) / 2; todo = (GA.s / GA.n + GB.s / GB.n) / 2
                        p2 = lig + 0.7 * (eq - gbase) * min(1, n0 / 40) + 0.2 * (racha - todo)
                if sa and sl is not None and sl.n >= 50:
                    SA, SB = REC[sa], REC[sb]
                    if SA.n >= 5 and SB.n >= 5:
                        ra, rb = SA.s / SA.n, SB.s / SB.n
                        # local en casa y visitante fuera, cada uno respecto a la media de la liga en ese evento
                        d = ((ra - sl.s / sl.n) * min(1, SA.n / 20) + (rb - sl.s / sl.n) * min(1, SB.n / 20)) / 2
                        p3 = lig + 0.7 * d
                if p1 is not None or p2 is not None:
                    casos.append((ix, f, li, sname, e, v, lig, p1, p2, p3))
        # actualizar historiales (después de usarlos)
        for e, v in ev.items():
            BUF[("L", li, sname, e)].add(v)
            if e in LADO:
                w = LADO[e][1]; loc = LADO[e][0] == "sc"
                BUF[("C", a, sname, ("m" if loc else "e") + w)].add(v)
                BUF[("C", b, sname, ("e" if loc else "m") + w)].add(v)
                BUF[("LP", li, sname, "m" + w)].add(v)
            else:
                BUF[("C", a, sname, e)].add(v); BUF[("C", b, sname, e)].add(v)
    for e, v in gen.items():
        BUF[("GLA", li, e)].add(v); BUF[("GL", li, e)].add(v)
        BUF[("GS", a, "H", e)].add(v); BUF[("GS", b, "A", e)].add(v)
        if e in LADO:
            w = LADO[e][1]; loc = LADO[e][0] == "sc"
            BUF[("G", a, ("m" if loc else "e") + w)].add(v); BUF[("G", b, ("e" if loc else "m") + w)].add(v)
            BUF[("GLP", li, "m" + w)].add(v)
        else:
            BUF[("G", a, e)].add(v); BUF[("G", b, e)].add(v)
print("casos", len(casos), file=sys.stderr)
pickle.dump(casos, open(OUT, "wb"))
