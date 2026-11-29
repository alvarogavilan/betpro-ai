"""Directo con la probabilidad de Bet365 antes del partido + el minuto real de cada gol.

Cruce: football-data.co.uk (cuotas Bet365 1X2 y más/menos 2.5) x Transfermarkt (minuto de cada gol),
por competición + fecha + marcador exacto (+ parecido de nombres). 11 ligas, 2019-2026.
Para cada partido: goles esperados según Bet365 -> probabilidad de gol en la 1ª parte -> cuota en directo
estimada minuto a minuto si sigue 0-0 (curva real de goles por minuto aprendida en entrenamiento, 6 % de margen).
Se compara con lo que pasó de verdad.  Entreno: 2019-20 a 2021-22.  Prueba a ciegas: 2022-23 a 2025-26.
Uso: python3 -I directo_bet365.py <carpeta_fd> <carpeta_transfermarkt> <salida.json>
"""
import csv, glob, json, math, os, re, sys, unicodedata
from collections import defaultdict
from datetime import datetime

FD, TM, OUT = sys.argv[1:4]
MAP = {"E0": "GB1", "SP1": "ES1", "I1": "IT1", "F1": "FR1", "D1": "L1", "T1": "TR1", "N1": "NL1", "P1": "PO1", "B1": "BE1", "G1": "GR1", "SC0": "SC1"}
NOMBRE = {"E0": "Premier League", "SP1": "LaLiga", "I1": "Serie A", "F1": "Ligue 1", "D1": "Bundesliga", "T1": "Turquía", "N1": "Eredivisie", "P1": "Portugal",
          "B1": "Bélgica", "G1": "Grecia", "SC0": "Escocia"}
MARGEN = 1.06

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
    if r["type"] == "Goals" and r["minute"].isdigit(): goles[r["game_id"]].append((int(r["minute"]), r["club_id"]))
tm = defaultdict(list)
for g in csv.DictReader(open(os.path.join(TM, "games.csv"))):
    if g["competition_id"] not in MAP.values(): continue
    try: hg, ag = int(g["home_club_goals"]), int(g["away_club_goals"])
    except ValueError: continue
    ev = sorted(goles.get(g["game_id"], []))
    if len(ev) != hg + ag: continue
    tm[(g["competition_id"], g["date"], hg, ag)].append((g["home_club_name"], g["away_club_name"], [m for m, _ in ev]))

def f(x):
    try: v = float(x); return v if v > 1 else None
    except (TypeError, ValueError): return None
def fecha(s):
    for fmt in ("%d/%m/%Y", "%d/%m/%y"):
        try: return datetime.strptime(s, fmt)
        except ValueError: pass
def pcum(l, k): return sum(math.exp(-l) * l ** j / math.factorial(j) for j in range(k + 1))
def lam_de(O, U):
    p = (1 / O) / (1 / O + 1 / U); lo, hi = 0.1, 8.0
    for _ in range(40):
        m = (lo + hi) / 2
        if 1 - pcum(m, 2) < p: lo = m
        else: hi = m
    return (lo + hi) / 2

partidos = []; sin = 0
for path in glob.glob(os.path.join(FD, "*_*.csv")):
    b = os.path.basename(path); div = b.split("_")[0]; season = b.split("_")[1][:4]
    if div not in MAP or b.startswith("new_"): continue
    for r in csv.DictReader(open(path, encoding="utf-8-sig", errors="replace")):
        d = fecha(r.get("Date", "")); O, U = f(r.get("B365>2.5")), f(r.get("B365<2.5"))
        try: hg, ag, hh, ha = int(r["FTHG"]), int(r["FTAG"]), int(r["HTHG"]), int(r["HTAG"])
        except (KeyError, ValueError): continue
        if not d or not O or not U: continue
        cands = tm.get((MAP[div], d.strftime("%Y-%m-%d"), hg, ag), [])
        best = max(cands, key=lambda c: sim(c[0], r["HomeTeam"]) + sim(c[1], r["AwayTeam"]), default=None)
        if not best or sim(best[0], r["HomeTeam"]) + sim(best[1], r["AwayTeam"]) < 0.5: sin += 1; continue
        mins = best[2]
        if sum(1 for m in mins if m <= 45) != hh + ha: sin += 1; continue   # el descanso cuadra con football-data
        H, D, A = f(r.get("B365H")), f(r.get("B365D")), f(r.get("B365A"))
        pfav = max(1 / H, 1 / A) / (1 / H + 1 / D + 1 / A) if H and D and A else None
        partidos.append(dict(div=div, season=season, d=d, lam=lam_de(O, U), mins=mins, pfav=pfav, partido=f"{r['HomeTeam']} - {r['AwayTeam']}"))
partidos.sort(key=lambda x: x["d"])
TRAIN = {"1920", "2021", "2122"}
tr = [x for x in partidos if x["season"] in TRAIN]; te = [x for x in partidos if x["season"] not in TRAIN]

# --- curva de intensidad de goles de la 1ª parte por minuto (entreno): qué fracción de los goles esperados de la 1ª parte quedan desde el minuto m
cnt = [0] * 46
for x in tr:
    for m in x["mins"]:
        if 1 <= m <= 45: cnt[m] += 1
tot = sum(cnt); resto = [sum(cnt[m + 1:]) / tot for m in range(46)]   # resto[m] = parte de los goles de 1ª que llegan después del minuto m
cuota_1t = sum(1 for x in tr if any(m <= 45 for m in x["mins"])) / len(tr)
share = sum(sum(1 for m in x["mins"] if m <= 45) for x in tr) / sum(x["lam"] for x in tr)   # goles de 1ª reales / goles esperados Bet365

def p_live(lam, m):  # prob. de gol entre el minuto m y el descanso si sigue 0-0 (modelo tipo casa de apuestas)
    return 1 - math.exp(-lam * share * resto[m])

def sim_estrategia(P, objetivo, sel=lambda x: True):
    out = dict(apuestas=0, aciertos=0, beneficio=0.0, minutos=defaultdict(int), meses=defaultdict(float), cuotas=0.0)
    for x in P:
        if not sel(x): continue
        for m in range(0, 41):
            c = 1 / (p_live(x["lam"], m) * MARGEN)
            if c >= objetivo: break
        else: continue
        if any(mm <= m for mm in x["mins"]): continue        # ya hubo gol antes: no hay apuesta
        ok = any(m < mm <= 45 for mm in x["mins"])
        g = (c - 1) * 100 if ok else -100
        out["apuestas"] += 1; out["aciertos"] += ok; out["beneficio"] += g; out["minutos"][m] += 1; out["meses"][x["d"].strftime("%Y-%m")] += g; out["cuotas"] += c
    n = out["apuestas"]
    if not n: return None
    return dict(apuestas=n, acierto=round(100 * out["aciertos"] / n, 1), cuotaMedia=round(out["cuotas"] / n, 2), cuotaMinima=round(n / out["aciertos"], 2),
                beneficio=round(out["beneficio"]), roi=round(out["beneficio"] / n, 2), minutoMedio=round(sum(k * v for k, v in out["minutos"].items()) / n, 1),
                mesesPositivos=sum(1 for v in out["meses"].values() if v > 0), mesesTotales=len(out["meses"]), fallaUnoDeCada=round(n / (n - out["aciertos"]), 2))

def p1t(x): return 1 - math.exp(-x["lam"] * share)
BANDAS = [("todos", lambda x: True), ("gol 1ª según Bet365 <65 %", lambda x: p1t(x) < .65), ("65-70 %", lambda x: .65 <= p1t(x) < .70),
          ("70-75 %", lambda x: .70 <= p1t(x) < .75), ("75 %+", lambda x: p1t(x) >= .75)]
estr = {}
for obj in (1.40, 1.44, 1.50, 1.60):
    estr[f"{obj:.2f}"] = {nb: dict(entreno=sim_estrategia(tr, obj, fn), prueba=sim_estrategia(te, obj, fn)) for nb, fn in BANDAS}
ligas = {}
for div in MAP:
    for nb, fn in BANDAS[:1] + BANDAS[3:]:
        a = sim_estrategia(tr, 1.44, lambda x, fn=fn: x["div"] == div and fn(x)); b = sim_estrategia(te, 1.44, lambda x, fn=fn: x["div"] == div and fn(x))
        if a and b: ligas[f"{NOMBRE[div]} · {nb}"] = dict(entreno=a, prueba=b)

# --- curva real: 0-0 en el minuto m -> % de gol antes del descanso, por banda de Bet365 (prueba), con la cuota que pondría la casa
curva = {}
for nb, fn in BANDAS:
    fila = {}
    for m in (0, 10, 15, 20, 25, 30, 35):
        sel = [x for x in te if fn(x) and not any(mm <= m for mm in x["mins"])]
        if not sel: continue
        real = sum(1 for x in sel if any(m < mm <= 45 for mm in x["mins"])) / len(sel)
        casa = sum(p_live(x["lam"], m) for x in sel) / len(sel)
        fila[f"min {m}"] = dict(partidos=len(sel), real=round(100 * real, 1), esperadoCasa=round(100 * casa, 1), cuotaMinima=round(1 / real, 2), cuotaCasaAprox=round(1 / (casa * MARGEN), 2))
    curva[nb] = fila

out = dict(partidosCruzados=len(partidos), sinCruzar=sin, entreno=len(tr), prueba=len(te), shareGoles1T=round(share, 3),
           estrategia=estr, porLiga=ligas, curva=curva, golesPorMinuto1T=cnt)
json.dump(out, open(OUT, "w"), ensure_ascii=False, indent=1, default=str)
print(f"cruzados {len(partidos)} (sin cruzar {sin}) · entreno {len(tr)} · prueba {len(te)} · parte de goles en 1ª {share:.3f}")
for obj, d in estr.items():
    print("== Entrar a", obj)
    for nb, v in d.items():
        a, b = v["entreno"], v["prueba"]
        if a and b: print(f"   {nb:28s} entreno {a['apuestas']:5d} {a['acierto']}% ROI {a['roi']:+.2f} | PRUEBA {b['apuestas']:5d} ap · {b['acierto']}% · min medio {b['minutoMedio']} · cuota {b['cuotaMedia']} · ROI {b['roi']:+.2f}% · {b['beneficio']:+d} € · meses+ {b['mesesPositivos']}/{b['mesesTotales']}")
print("== Curva real (prueba) vs lo que espera la casa:")
for nb, fila in curva.items(): print("  ", nb, {k: (v["real"], v["esperadoCasa"]) for k, v in fila.items()})
print("== Por liga, entrar a 1.44:")
for k, v in sorted(ligas.items(), key=lambda kv: -kv[1]["prueba"]["roi"]): print(f"   {k:40s} entreno {v['entreno']['apuestas']:4d} ROI {v['entreno']['roi']:+.1f} | prueba {v['prueba']['apuestas']:4d} {v['prueba']['acierto']}% ROI {v['prueba']['roi']:+.1f}")
