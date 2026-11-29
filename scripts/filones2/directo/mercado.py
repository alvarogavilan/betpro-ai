"""Prueba decisiva: candidatos A (0-0 al 25' -> +2.5), B (0-0 al 20' -> +2.5) y D (0-0 al descanso -> 2+ goles en la 2ª)
contra un precio de MERCADO: cuota prepartido +/-2.5 de Pinnacle (cierre si hay; sin margen) -> lambda Poisson del total
-> fracción de goles que queda según la curva real por minuto (aprendida en 2019-20..2022-23) -> p en directo.
Filtro de equipos = fórmula 'gen' del estudio (solo historial de resultados, SIN usar la línea prepartido).
Cruce football-data x Transfermarkt (minuto de cada gol) para A/B (11 ligas); D solo necesita football-data (22 divisiones).
Periodos: P1 = 2023-24, P2 = 2024-25, P3 = 2025-26 + 2026-27. Uso: python3 -I mercado.py <carpeta_fd> <carpeta_tm> <salida.json>"""
import csv, glob, json, math, os, re, sys, unicodedata
from collections import defaultdict, deque
from datetime import datetime
FD, TM, OUT = sys.argv[1:4]
MAP = {"E0": "GB1", "SP1": "ES1", "I1": "IT1", "F1": "FR1", "D1": "L1", "T1": "TR1", "N1": "NL1", "P1": "PO1", "B1": "BE1", "G1": "GR1", "SC0": "SC1"}
def norm(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"\b(fc|cf|ac|sc|afc|ss|as|sv|fk|sk|club|football|futbol|de|calcio|the|1\.|sad|rcd|cd|ud|sd|real|vfl|vfb|tsg|bv|kv|krc|rsc|kaa|royal)\b", " ", s)
    return set(t for t in re.split(r"[^a-z0-9]+", s) if len(t) > 2)
def sim(a, b):
    A, B = norm(a), norm(b)
    if not A or not B: return 0
    return len(A & B) / min(len(A), len(B)) + (0.5 if any(x[:4] == y[:4] for x in A for y in B) else 0)
goles = defaultdict(list)
for r in csv.DictReader(open(os.path.join(TM, "game_events.csv"))):
    if r["type"] == "Goals" and r["minute"].isdigit(): goles[r["game_id"]].append(int(r["minute"]))
tm = defaultdict(list)
for g in csv.DictReader(open(os.path.join(TM, "games.csv"))):
    if g["competition_id"] not in MAP.values(): continue
    try: hg, ag = int(g["home_club_goals"]), int(g["away_club_goals"])
    except ValueError: continue
    ev = sorted(goles.get(g["game_id"], []))
    if len(ev) != hg + ag: continue
    tm[(g["competition_id"], g["date"], hg, ag)].append((g["home_club_name"], g["away_club_name"], ev))
def fl(x):
    try: v = float(x); return v if v > 1 else None
    except (TypeError, ValueError): return None
def fecha(s):
    for fmt in ("%d/%m/%Y", "%d/%m/%y"):
        try: return datetime.strptime(s, fmt)
        except ValueError: pass
def pcum(l, k): return sum(math.exp(-l) * l ** j / math.factorial(j) for j in range(k + 1))
def lam_de(p):
    lo, hi = 0.05, 9.0
    for _ in range(50):
        m = (lo + hi) / 2
        if 1 - pcum(m, 2) < p: lo = m
        else: hi = m
    return (lo + hi) / 2
P = []; fuente = defaultdict(int); sin = 0; vistos = set()
for path in sorted(glob.glob(os.path.join(FD, "*_*.csv"))):
    b = os.path.basename(path)
    if b.startswith("new_"): continue
    div, season = b.split("_")[0], b.split("_")[1][:4]
    for r in csv.DictReader(open(path, encoding="utf-8-sig", errors="replace")):
        d = fecha(r.get("Date", ""))
        try: hg, ag, hh, ha = int(r["FTHG"]), int(r["FTAG"]), int(r["HTHG"]), int(r["HTAG"])
        except (KeyError, ValueError, TypeError): continue
        if not d or hh > hg or ha > ag: continue
        k = (div, d, r["HomeTeam"], r["AwayTeam"])
        if k in vistos: continue
        vistos.add(k)
        po = None
        for O, U, nm in (("PC>2.5", "PC<2.5", "Pinnacle cierre"), ("P>2.5", "P<2.5", "Pinnacle"), ("B365C>2.5", "B365C<2.5", "Bet365 cierre"), ("B365>2.5", "B365<2.5", "Bet365")):
            o, u = fl(r.get(O)), fl(r.get(U))
            if o and u: po = (1 / o) / (1 / o + 1 / u); fuente[nm] += 1; break
        if po is None: continue
        mins = None
        if div in MAP:
            cands = tm.get((MAP[div], d.strftime("%Y-%m-%d"), hg, ag), [])
            best = max(cands, key=lambda c: sim(c[0], r["HomeTeam"]) + sim(c[1], r["AwayTeam"]), default=None)
            if best and sim(best[0], r["HomeTeam"]) + sim(best[1], r["AwayTeam"]) >= 0.5 and sum(1 for m in best[2] if m <= 45) == hh + ha: mins = best[2]
            else: sin += 1
        pais = re.sub(r"\d", "", div)
        P.append(dict(div=div, season=season, d=d, f=int(d.strftime("%Y%m%d")), h=pais + "|" + r["HomeTeam"], a=pais + "|" + r["AwayTeam"],
                      hg=hg, ag=ag, hh=hh, ha=ha, lam=lam_de(po), mins=mins))
P.sort(key=lambda x: x["f"])
print("partidos fd con cuota +/-2.5:", len(P), dict(fuente), "| con minutos TM:", sum(1 for x in P if x["mins"] is not None), "| sin cruce:", sin, file=sys.stderr)
TRAIN = {"1920", "2021", "2122", "2223"}
def per(s): return None if s in TRAIN else {"2324": "P1", "2425": "P2"}.get(s, "P3")
# curva real: fracción de goles después del minuto m (entreno, partidos con minutos) y fracción en la 2ª parte (entreno fd)
tg = [m for x in P if x["season"] in TRAIN and x["mins"] for m in x["mins"]]
FR = {m: sum(1 for z in tg if z >= m) / len(tg) for m in (20, 25)}
t1 = sum(x["hh"] + x["ha"] for x in P if x["season"] in TRAIN); tt = sum(x["hg"] + x["ag"] for x in P if x["season"] in TRAIN)
FR["HT"] = 1 - t1 / tt
print("fracción de goles que quedan:", {k: round(v, 3) for k, v in FR.items()}, file=sys.stderr)
SIT = {"A": ("Z25", 25, 2, 0.08), "B": ("Z20", 20, 2, 0.08), "D": ("HT", "HT", 1, 0.05)}  # (nombre, minuto, k: gana si goles que faltan > k... ver abajo)
class R:
    __slots__ = ("n", "s", "u")
    def __init__(s): s.n = 0; s.s = 0; s.u = deque(maxlen=10)
    def add(s, v): s.n += 1; s.s += v; s.u.append(v)
REC = defaultdict(R); PEND = []; FA = None
casos = []
for x in P:
    if x["f"] != FA:
        for k, v in PEND: REC[k].add(v)
        PEND.clear(); FA = x["f"]
    t = x["hg"] + x["ag"]; ev_gen = {"O25": t >= 3, "O15": t >= 2}
    sits = []
    if x["hh"] + x["ha"] == 0: sits.append(("D", "O15", t >= 2))           # 0-0 al descanso -> 2+ goles en la 2ª
    if x["mins"] is not None:
        for c, m in (("A", 25), ("B", 20)):
            if not any(z < m for z in x["mins"]): sits.append((c, "O25", t >= 3))
    for c, an, ok in sits:
        L = REC[("L", x["div"], c)]; GL = REC[("GL", x["div"], an)]; A, B = REC[("G", x["h"], an)], REC[("G", x["a"], an)]
        p = per(x["season"])
        # mercado: lambda que queda; O2.5 desde 0-0 -> >=3 goles más ; D: 2+ en la 2ª
        lr = x["lam"] * FR[{"A": 25, "B": 20, "D": "HT"}[c]]
        pm = 1 - pcum(lr, 2 if an == "O25" else 1)
        pg = None
        if L.n >= 30 and GL.n >= 50 and A.n >= 8 and B.n >= 8:
            lig = L.s / L.n; n0 = A.n + B.n; eq = (A.s + B.s) / n0
            racha = (sum(A.u) / len(A.u) + sum(B.u) / len(B.u)) / 2; todo = (A.s / A.n + B.s / B.n) / 2
            pg = lig + 0.7 * (eq - GL.s / GL.n) * min(1, n0 / 40) + 0.2 * (racha - todo)
            casos.append(dict(c=c, per=p, season=x["season"], f=x["f"], ok=ok, pm=pm, lig=lig, d=pg - lig, lr=lr))
        PEND.append((("L", x["div"], c), ok))
    for an, v in ev_gen.items():
        PEND += [(("GL", x["div"], an), v), (("G", x["h"], an), v), (("G", x["a"], an), v)]
# recalibración justa del mercado: factor k en lambda por candidato, ajustado SOLO con 2022-23 (último año de entreno con casos)
def ajusta(cs, kk):
    return sum(1 - pcum(c["lr"] * kk, 2 if c["c"] in "AB" else 1) for c in cs)
K = {}
for c in "ABD":
    cs = [z for z in casos if z["c"] == c and z["season"] == "2223"]; obj = sum(z["ok"] for z in cs)
    lo, hi = 0.5, 1.5
    for _ in range(40):
        m = (lo + hi) / 2
        if ajusta(cs, m) < obj: lo = m
        else: hi = m
    K[c] = round((lo + hi) / 2, 3)
for z in casos: z["pmc"] = 1 - pcum(z["lr"] * K[z["c"]], 2 if z["c"] in "AB" else 1)
def st(sel, key):
    n = len(sel)
    if not n: return None
    w = sum(z["ok"] for z in sel); e = sum(z[key] for z in sel)
    ben = sum((1 / (z[key] * 1.06) - 1) if z["ok"] else -1 for z in sel); ben4 = sum((1.04 / (z[key] * 1.06) - 1) if z["ok"] else -1 for z in sel)
    meses = defaultdict(float)
    for z in sel: meses[z["f"] // 100] += (1 / (z[key] * 1.06) - 1) if z["ok"] else -1
    return dict(n=n, real=round(100 * w / n, 1), esperado=round(100 * e / n, 1), puntos=round(100 * (w - e) / n, 1), roi=round(100 * ben / n, 1),
                roi4=round(100 * ben4 / n, 1), cuotaMedia=round(sum(1 / (z[key] * 1.06) for z in sel) / n, 2), meses=f"{sum(1 for v in meses.values() if v > 0)}/{len(meses)}")
RES = dict(fraccionRestante=FR, factorRecalibracion=K, fuentes=dict(fuente), candidatos={})
for c in "ABD":
    dmin = SIT[c][3]; out = {}
    for p in ("P1", "P2", "P3"):
        todos = [z for z in casos if z["c"] == c and z["per"] == p]
        sel = [z for z in todos if z["d"] >= dmin and 0.15 <= z["lig"] <= 0.85]
        out[p] = dict(todos_mercado=st(todos, "pm"), todos_mercadoRecal=st(todos, "pmc"), todos_liga=st(todos, "lig"),
                      filtro_vsLiga=st(sel, "lig"), filtro_vsMercado=st(sel, "pm"), filtro_vsMercadoRecal=st(sel, "pmc"))
    RES["candidatos"][c] = out
    print(f"\n== {c} ({SIT[c][0]}), factor recalibración {K[c]}")
    for p, o in out.items():
        print(f" {p}:")
        for k, v in o.items():
            if v: print(f"   {k:22s} n={v['n']:5d} real {v['real']}% esperado {v['esperado']}% pts {v['puntos']:+} | ROI a 1/(p·1.06) {v['roi']:+} (+4%: {v['roi4']:+}) cuota {v['cuotaMedia']} meses {v['meses']}")
json.dump(RES, open(OUT, "w"), ensure_ascii=False, indent=1)
# gradiente: ¿cuanto más alto el filtro de equipos, más puntos sobre el mercado? (todos los casos, por tramos de d)
print("\n== Puntos sobre mercado recalibrado por tramo del filtro de equipos (d = prob_equipos - liga)")
GR = {}
for c in "ABD":
    for lo, hi in ((-1, 0), (0, 0.03), (0.03, 0.05), (0.05, 1)):
        fila = {p: st([z for z in casos if z["c"] == c and z["per"] == p and lo <= z["d"] < hi], "pmc") for p in ("P1", "P2", "P3")}
        GR[f"{c} d[{lo},{hi})"] = fila
        print(f" {c} d en [{lo},{hi}): " + " | ".join(f"{p} n={v['n']} pts {v['puntos']:+} ROI {v['roi']:+}" for p, v in fila.items() if v))
RES["gradiente"] = GR
json.dump(RES, open(OUT, "w"), ensure_ascii=False, indent=1)
