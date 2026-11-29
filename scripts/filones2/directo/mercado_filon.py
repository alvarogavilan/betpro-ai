"""FILÓN ACTUAL (0-0 al 12' -> gol antes del descanso) contra precio de mercado. Basado en mercado.py.
Prueba decisiva: candidatos A (0-0 al 25' -> +2.5), B (0-0 al 20' -> +2.5) y D (0-0 al descanso -> 2+ goles en la 2ª)
contra un precio de MERCADO: cuota prepartido +/-2.5 de Pinnacle (cierre si hay; sin margen) -> lambda Poisson del total
-> fracción de goles que queda según la curva real por minuto (aprendida en 2019-20..2022-23) -> p en directo.
Filtro de equipos = fórmula 'gen' del estudio (solo historial de resultados, SIN usar la línea prepartido).
Cruce football-data x Transfermarkt (minuto de cada gol) para A/B (11 ligas); D solo necesita football-data (22 divisiones).
Periodos: P1 = 2023-24, P2 = 2024-25, P3 = 2025-26 + 2026-27. Uso: python3 -I mercado.py <carpeta_fd> <carpeta_tm> <salida.json>  (script: mercado_filon.py)"""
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
tg = [m for x in P if x["season"] in TRAIN and x["mins"] for m in x["mins"]]
FR12 = sum(1 for z in tg if 12 <= z <= 45) / len(tg)
print("fracción de los goles del partido entre el 12' y el descanso (entreno):", round(FR12, 3), file=sys.stderr)
class R:
    __slots__ = ("n", "s", "u")
    def __init__(s): s.n = 0; s.s = 0; s.u = deque(maxlen=10)
    def add(s, v): s.n += 1; s.s += v; s.u.append(v)
REC = defaultdict(R); PEND = []; FA = None; casos = []
for x in P:
    if x["f"] != FA:
        for k, v in PEND: REC[k].add(v)
        PEND.clear(); FA = x["f"]
    g1 = x["hh"] + x["ha"] > 0
    PEND.append((("L1T", x["div"]), g1))                       # % de gol en la 1ª parte de la liga (todos los partidos)
    if x["mins"] is None or any(z < 12 for z in x["mins"]): continue
    L, A, B, L1 = REC[("L", x["div"])], REC[("C", x["h"])], REC[("C", x["a"])], REC[("L1T", x["div"])]
    if L.n >= 30 and A.n >= 5 and B.n >= 5 and L1.n >= 30:
        lig = L.s / L.n; n0 = A.n + B.n; eq = (A.s + B.s) / n0
        racha = (sum(A.u) / len(A.u) + sum(B.u) / len(B.u)) / 2; todo = (A.s / A.n + B.s / B.n) / 2
        prob = lig + 0.7 * (eq - lig) * min(1, n0 / 40) + 0.2 * (racha - todo)
        casos.append(dict(per=per(x["season"]), season=x["season"], f=x["f"], ok=g1, lr=x["lam"] * FR12, lig=lig, prob=prob, d=prob - lig, l1=L1.s / L1.n))
    PEND += [(("L", x["div"]), g1), (("C", x["h"]), g1), (("C", x["a"]), g1)]
for z in casos: z["pm"] = 1 - math.exp(-z["lr"])
cs = [z for z in casos if z["season"] == "2223"]; obj = sum(z["ok"] for z in cs); lo, hi = 0.5, 1.5
for _ in range(40):
    m = (lo + hi) / 2
    if sum(1 - math.exp(-z["lr"] * m) for z in cs) < obj: lo = m
    else: hi = m
K = round((lo + hi) / 2, 3)
for z in casos: z["pmc"] = 1 - math.exp(-z["lr"] * K)
def st(sel, key):
    n = len(sel)
    if not n: return None
    w = sum(z["ok"] for z in sel); e = sum(z[key] for z in sel)
    ben = sum((1 / (z[key] * 1.06) - 1) if z["ok"] else -1 for z in sel); b15 = sum(0.5 if z["ok"] else -1 for z in sel)
    meses = defaultdict(float)
    for z in sel: meses[z["f"] // 100] += (1 / (z[key] * 1.06) - 1) if z["ok"] else -1
    return dict(n=n, real=round(100 * w / n, 1), esperado=round(100 * e / n, 1), puntos=round(100 * (w - e) / n, 1), roiMercado=round(100 * ben / n, 1),
                roi150=round(100 * b15 / n, 1), cuotaMercado=round(sum(1 / (z[key] * 1.06) for z in sel) / n, 2),
                pctCuotaMercadoMin150=round(100 * sum(1 for z in sel if 1 / (z[key] * 1.06) >= 1.5) / n), meses=f"{sum(1 for v in meses.values() if v > 0)}/{len(meses)}")
RES = dict(fraccion12a45=FR12, factorRecal=K, bloques={})
def bloque(nombre, filt):
    RES["bloques"][nombre] = {}
    print(f"\n== {nombre}")
    for p in ("P1", "P2", "P3"):
        sel = [z for z in casos if z["per"] == p and filt(z)]
        for key, et in (("pm", "mercado"), ("pmc", "mercado recal."), ("lig", "liga")):
            v = st(sel, key); RES["bloques"][nombre][f"{p}|{et}"] = v
            if v: print(f" {p} vs {et:15s} n={v['n']:5d} real {v['real']}% esperado {v['esperado']}% pts {v['puntos']:+} | ROI cuota {et} {v['roiMercado']:+} · ROI a 1.50 {v['roi150']:+} · cuota media {v['cuotaMercado']} ({v['pctCuotaMercadoMin150']}% >=1.50) meses {v['meses']}")
print("factor recalibración", K)
bloque("todos 0-0 al 12'", lambda z: True)
bloque("regla actual: prob>=66% y liga 1ªparte>=74%", lambda z: z["prob"] >= 0.66 and z["l1"] >= 0.74)
bloque("regla relajada: prob>=66% (cualquier liga)", lambda z: z["prob"] >= 0.66)
print("\n== tramos del filtro (d = prob - liga), puntos sobre mercado recalibrado")
for lo_, hi_ in ((-1, 0), (0, 0.03), (0.03, 0.05), (0.05, 1)):
    fila = {p: st([z for z in casos if z["per"] == p and lo_ <= z["d"] < hi_], "pmc") for p in ("P1", "P2", "P3")}
    RES["bloques"][f"tramo d[{lo_},{hi_})"] = fila
    print(f" d [{lo_},{hi_}): " + " | ".join(f"{p} n={v['n']} pts {v['puntos']:+} ROImerc {v['roiMercado']:+} ROI1.50 {v['roi150']:+}" for p, v in fila.items() if v))
json.dump(RES, open(OUT, "w"), ensure_ascii=False, indent=1)
