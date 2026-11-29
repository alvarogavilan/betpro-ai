"""Todos los deportes con cuota real: millones de apuestas ficticias de 100 €, elegidas a ciegas.

Fuentes (Hugging Face, licencias en cada conjunto):
  - Tenis ATP/WTA 2025-2026 con cuotas de cierre (minmaxxxer/atp-wta-matches-with-odds).
  - NBA 2024-27, NHL 2025-27, MLB 2025, NFL 2025-26: probabilidad de cierre sin margen, hándicap y total (minmaxxxer/*).
  - Props de jugadores NBA/NHL de Pinnacle, octubre 2026, con cuotas y resultado.
  - eSports (CS2, LoL, Dota, Valorant): 30 días con cuotas de apertura y cierre.
  - Carreras de caballos de Francia 2014-2026 con los pagos reales del PMU.
Cuotas: tenis y ganador (moneyline) = cuota justa / 1.05 (margen típico de Bet365); hándicap/total EE. UU. = probabilidad
de cierre sin margen / 1.045 (≈ -110 cuando es 50 %). Props y eSports = cuota real de cierre. Caballos = pago real del PMU.
Cada mercado se parte en grupos (franja de probabilidad, local/visitante, nivel, superficie, movimiento de la
línea...). Se eligen con el periodo de entrenamiento los grupos con ROI >= 4 % y suficientes apuestas, y se
comprueban a ciegas en el periodo de prueba. Además se monta el calendario del mes 26/10-25/11/2026.
Uso: python3 -I multideporte.py <carpeta_hf> <salida.json>
"""
import csv, glob, json, os, sys
from collections import defaultdict
from itertools import combinations

HF, OUT = sys.argv[1:3]
MARGEN_ML = 1.05
MES_INI, MES_FIN = "2026-10-26", "2026-11-25"
apuestas = []  # dict(dep, fecha, mercado, grupos{...}, cuota, benef, ok, periodo)

def fl(x):
    try: return float(x)
    except (TypeError, ValueError): return None
def banda_p(p):
    for c, n in ((0.2, "<20 %"), (0.35, "20-35 %"), (0.5, "35-50 %"), (0.6, "50-60 %"), (0.7, "60-70 %"), (0.8, "70-80 %"), (0.9, "80-90 %")):
        if p < c: return n
    return "90 %+"
def mov(d):
    return "sube 3+ pts" if d >= 0.03 else ("baja 3+ pts" if d <= -0.03 else "estable")
def add(dep, fecha, mercado, grupos, cuota, ok, periodo, push=False):
    b = 0.0 if push else ((cuota - 1) * 100 if ok else -100)
    apuestas.append(dict(dep=dep, fecha=fecha, mercado=mercado, g=grupos, cuota=round(cuota, 3), benef=b, ok=bool(ok) and not push, periodo=periodo))

# ---------------- Tenis ----------------
for f in sorted(glob.glob(os.path.join(HF, "tenis", "*.csv"))):
    tour = "ATP" if "atp" in os.path.basename(f) else "WTA"
    for r in csv.DictReader(open(f)):
        wp, wo = fl(r["winner_close_prob"]), fl(r["winner_open_prob"])
        wf, lf = fl(r["winner_close_fair_odds"]), fl(r["loser_close_fair_odds"])
        if not (wp and wf and lf) or "W/O" in r["score"]: continue
        d = r["start_time_utc"][:10] or r["tourney_date"]
        per = "mes" if MES_INI <= d <= MES_FIN else ("entreno" if d < "2026-05-01" else "prueba")
        nivel = {"G": "Grand Slam", "M": "Masters/1000", "A": "ATP/WTA 250-500", "F": "Finals", "D": "Equipos"}.get(r["tourney_level"], "otro")
        for lado, p, po, fair, ok in (("ganador", wp, wo, wf, True), ("perdedor", 1 - wp, 1 - wo if wo else None, lf, False)):
            rol = "favorito" if p >= 0.5 else "no favorito"
            g = dict(circuito=tour, superficie=r["surface"], nivel=nivel, rol=rol, prob=banda_p(p), linea=mov(p - po) if po else "sin apertura",
                     ronda="final/semis" if r["round"] in ("F", "SF") else "rondas previas")
            add("Tenis", d, "Ganador del partido", g, fair / MARGEN_ML, ok, per)

# ---------------- EE. UU. (NBA, NHL, MLB, NFL) ----------------
LIGA = {"nba": "NBA", "nhl": "NHL", "mlb": "MLB", "nfl": "NFL"}
for f in sorted(glob.glob(os.path.join(HF, "*", "*.csv"))):
    b = os.path.basename(f)
    if not b.startswith(("nba_", "nhl_", "mlb_", "nfl_")): continue
    dep = LIGA[b[:3]]
    rows = list(csv.DictReader(open(f)))
    for r in rows:
        try: hs, as_ = int(r["home_score"]), int(r["away_score"])
        except ValueError: continue
        d = r["date_et"]
        if dep in ("NBA", "NHL", "NFL"):
            per = "mes" if MES_INI <= d <= MES_FIN else ("prueba" if r["season"] in ("2026-27", "2026") else "entreno")
        else:
            per = "entreno" if d < "2025-07-15" else "prueba"
        hp, ho = fl(r["close_home_win_prob"]), fl(r["open_home_win_prob"])
        fh, fa = fl(r["close_fair_home_odds"]), fl(r["close_fair_away_odds"])
        if hp and fh and fa:
            for lado, p, po, fair, ok in (("local", hp, ho, fh, hs > as_), ("visitante", 1 - hp, 1 - ho if ho else None, fa, as_ > hs)):
                g = dict(lado=lado, rol="favorito" if p >= 0.5 else "no favorito", prob=banda_p(p), linea=mov(p - po) if po else "sin apertura")
                add(dep, d, "Ganador (moneyline)", g, fair / MARGEN_ML, ok, per)
        sh, so = fl(r["close_spread_home"]), fl(r["open_spread_home"]); cp = fl(r["close_home_cover_prob"]); op = fl(r["close_over_prob"])
        if r["ats_result"] in ("home", "away", "push") and sh is not None:
            m = (sh - so) if so is not None else 0
            for lado in ("home", "away"):
                hacia = "la línea se movió a su favor" if (m < 0 and lado == "away") or (m > 0 and lado == "home") else ("en su contra" if m != 0 else "sin movimiento")
                g = dict(lado="local" if lado == "home" else "visitante", rol="favorito" if (sh < 0) == (lado == "home") else "no favorito",
                         spread=("hándicap grande" if abs(sh) >= 7.5 else "medio" if abs(sh) >= 3.5 else "pequeño") if dep in ("NBA", "NFL") else "±1.5", movimiento=hacia)
                pc = (cp if lado == "home" else 1 - cp) if cp else 0.5
                if not 0.05 < pc < 0.95: continue
                add(dep, d, "Hándicap", g, 1 / pc / 1.045, r["ats_result"] == lado, per, push=r["ats_result"] == "push")
        tc, to = fl(r["close_total"]), fl(r["open_total"])
        if r["total_result"] in ("over", "under", "push") and tc is not None:
            m = (tc - to) if to is not None else 0
            for lado in ("over", "under"):
                g = dict(lado="más" if lado == "over" else "menos", movimiento="total subió" if m > 0 else ("total bajó" if m < 0 else "sin movimiento"))
                po_ = (op if lado == "over" else 1 - op) if op else 0.5
                if not 0.05 < po_ < 0.95: continue
                add(dep, d, "Total de puntos/goles", g, 1 / po_ / 1.045, r["total_result"] == lado, per, push=r["total_result"] == "push")

# ---------------- Props de jugadores (Pinnacle, octubre 2026) ----------------
for f in glob.glob(os.path.join(HF, "pinnacle-player-props-results-nba-nhl", "*.csv")):
    for r in csv.DictReader(open(f)):
        if r["result"] not in ("over", "under", "push"): continue
        co, cu, fo = fl(r["close_over"]), fl(r["close_under"]), fl(r["close_fair_over"])
        if not (co and cu and fo): continue
        d = r["date_utc"]; per = "entreno" if d < "2026-10-28" else "mes"
        mv = (fo - fl(r["open_fair_over"])) if fl(r["open_fair_over"]) else 0
        for lado, c, p in (("over", co, fo), ("under", cu, 1 - fo)):
            g = dict(liga=r["league"], estadistica=r["stat"], lado="más" if lado == "over" else "menos", prob=banda_p(p), linea=mov(mv if lado == "over" else -mv))
            add("Props jugadores", d, "Prop de jugador", g, c, r["result"] == lado, per, push=r["result"] == "push")

# ---------------- eSports (30 días) ----------------
for r in csv.DictReader(open(os.path.join(HF, "esports", "odds30d.csv"))):
    c1, c2, p1, po1 = fl(r["close_team1_decimal"]), fl(r["close_team2_decimal"]), fl(r["close_team1_vigfree_prob"]), fl(r["open_team1_vigfree_prob"])
    if not (c1 and c2 and p1) or r["team1_won"] not in ("0", "1"): continue
    d = r["starts_at_utc"][:10]
    for c, p, po, ok in ((c1, p1, po1, r["team1_won"] == "1"), (c2, 1 - p1, 1 - po1 if po1 else None, r["team1_won"] == "0")):
        g = dict(juego=r["esport"], rol="favorito" if p >= 0.5 else "no favorito", prob=banda_p(p), linea=mov(p - po) if po else "sin apertura")
        add("eSports", d, "Ganador de la serie", g, c, ok, "mes")

# ---------------- Caballos (PMU Francia) ----------------
try:
    import pandas as pd
    P = pd.concat([pd.read_parquet(x, columns=["raceKey", "date", "numPmu", "statut", "nombreCourses", "nombreVictoires", "nombrePlaces", "musique"])
                   for x in sorted(glob.glob(os.path.join(HF, "caballos", "participants-*.parquet")))])
    R = pd.concat([pd.read_parquet(x, columns=["raceKey", "typePari", "dividendePourUnEuro", "combinaison"]) for x in sorted(glob.glob(os.path.join(HF, "caballos", "rapports-*.parquet")))])
    C = pd.concat([pd.read_parquet(x, columns=["raceKey", "discipline", "nombreDeclaresPartants", "ordreArrivee"]) for x in sorted(glob.glob(os.path.join(HF, "caballos", "courses-*.parquet")))])
    P = P[(P.statut == "PARTANT") & (P.nombreCourses >= 5)].copy()
    P["tv"] = P.nombreVictoires / P.nombreCourses; P["tp"] = P.nombrePlaces / P.nombreCourses
    P["ult"] = P.musique.fillna("").str.extract(r"^(\d)")[0]
    gan = R[R.typePari == "SIMPLE_GAGNANT"].drop_duplicates("raceKey").set_index("raceKey")
    pla = R[R.typePari == "SIMPLE_PLACE"]
    pla_div = {(k, str(c)): v for k, c, v in zip(pla.raceKey, pla.combinaison, pla.dividendePourUnEuro)}
    disc = C.set_index("raceKey").discipline.to_dict()
    for crit, col in (("mejor % de victorias", "tv"), ("mejor % de colocado", "tp")):
        top = P.sort_values(col, ascending=False).drop_duplicates("raceKey")
        for k, d, num, ult in zip(top.raceKey, top.date, top.numPmu, top.ult):
            if k not in gan.index: continue
            per = "entreno" if d < "2023-01-01" else "prueba"
            ganador = str(gan.at[k, "combinaison"]) == str(num)
            cuota = gan.at[k, "dividendePourUnEuro"] / 100 if ganador else 2.0
            g = dict(criterio=crit, disciplina=disc.get(k, "?"), ultimaCarrera="ganó la última" if ult == "1" else ("colocado (2-3)" if ult in ("2", "3") else "otra"))
            add("Caballos", d, "Ganador (simple gagnant)", g, cuota if ganador else 2.0, ganador, per)
            dv = pla_div.get((k, str(num)))
            add("Caballos", d, "Colocado (simple placé)", g, dv / 100 if dv else 1.5, dv is not None, per)
except Exception as e:
    print("caballos:", e)

# ---------------- Búsqueda de grupos ----------------
def res(sel):
    n = len(sel); w = sum(x["ok"] for x in sel); b = sum(x["benef"] for x in sel)
    return dict(apuestas=n, acierto=round(100 * w / n, 1) if n else None, beneficio=round(b), roi=round(b / n, 2) if n else None,
                cuotaMedia=round(sum(x["cuota"] for x in sel) / n, 2) if n else None)
grupos = defaultdict(lambda: defaultdict(list))
for x in apuestas:
    keys = sorted(x["g"])
    for r in range(0, min(3, len(keys)) + 1):
        for comb in combinations(keys, r):
            k = (x["dep"], x["mercado"]) + tuple(f"{c}={x['g'][c]}" for c in comb)
            grupos[k][x["periodo"]].append(x)
MIN = {"Tenis": 300, "NBA": 150, "NHL": 150, "MLB": 200, "NFL": 60, "Props jugadores": 150, "eSports": 30, "Caballos": 1000}
mercados, elegidos = {}, []
for k, per in grupos.items():
    if len(k) == 2:
        mercados[" · ".join(k)] = {p: res(v) for p, v in per.items()}
    tr = per.get("entreno", [])
    if len(tr) < MIN.get(k[0], 200): continue
    rt = res(tr)
    if rt["roi"] < 4: continue
    te = per.get("prueba", []); ms = per.get("mes", [])
    elegidos.append(dict(grupo=" · ".join(k), dep=k[0], entreno=rt, prueba=res(te) if te else None, mes=res(ms) if ms else None, _k=k))
elegidos.sort(key=lambda o: -o["entreno"]["roi"])
# Grupos que siguen ganando a ciegas (prueba con muestra suficiente)
aguantan = [o for o in elegidos if o["prueba"] and o["prueba"]["apuestas"] >= MIN.get(o["dep"], 200) // 3 and o["prueba"]["roi"] > 0]
por_dep = defaultdict(lambda: dict(elegidos=0, aguantan=0))
for o in elegidos:
    por_dep[o["dep"]]["elegidos"] += 1
    if o in aguantan: por_dep[o["dep"]]["aguantan"] += 1

# ---------------- Calendario del mes con los grupos elegidos (sin repetir la misma apuesta) ----------------
claves = [o["_k"] for o in elegidos]
vistos = set(); dias = defaultdict(lambda: dict(apuestas=0, aciertos=0, beneficio=0.0, deportes=defaultdict(float)))
porDepMes = defaultdict(lambda: [0, 0, 0.0])
for k in claves:
    for x in grupos[k].get("mes", []):
        i = id(x)
        if i in vistos: continue
        vistos.add(i)
        dd = dias[x["fecha"]]; dd["apuestas"] += 1; dd["aciertos"] += x["ok"]; dd["beneficio"] += x["benef"]; dd["deportes"][x["dep"]] += x["benef"]
        e = porDepMes[x["dep"]]; e[0] += 1; e[1] += x["ok"]; e[2] += x["benef"]
cal = {k: dict(apuestas=v["apuestas"], aciertos=v["aciertos"], beneficio=round(v["beneficio"]), deportes={a: round(b) for a, b in v["deportes"].items()}) for k, v in sorted(dias.items())}
for o in elegidos: o.pop("_k")
tot = sum(v["beneficio"] for v in cal.values()); n = sum(v["apuestas"] for v in cal.values())
out = dict(apuestasFicticias=len(apuestas), gruposProbados=len(grupos), mercados=mercados,
           porDeporte={k: v for k, v in por_dep.items()}, elegidosTop=elegidos[:120], aguantanAciegas=sorted(aguantan, key=lambda o: -o["prueba"]["roi"])[:60],
           mes=dict(desde=MES_INI, hasta=MES_FIN, apuestas=n, beneficio=round(tot), roi=round(tot / n, 2) if n else None,
                    porDeporte={k: dict(apuestas=v[0], acierto=round(100 * v[1] / v[0], 1), beneficio=round(v[2]), roi=round(v[2] / v[0], 2)) for k, v in porDepMes.items()}, dias=cal))
json.dump(out, open(OUT, "w"), ensure_ascii=False, indent=1)
print(f"apuestas ficticias {len(apuestas):,} · grupos {len(grupos):,}")
print("== Mercados enteros:")
for k, v in sorted(mercados.items()): print("  ", k, {p: (x["apuestas"], x["acierto"], x["roi"]) for p, x in v.items()})
print("== Por deporte (grupos que ganaban en entreno / siguen ganando a ciegas):", dict(por_dep))
print("== Aguantan a ciegas (top 30):")
for o in out["aguantanAciegas"][:30]: print(f"   {o['grupo']}: entreno {o['entreno']['apuestas']} ROI {o['entreno']['roi']} | prueba {o['prueba']['apuestas']} ap {o['prueba']['acierto']}% ROI {o['prueba']['roi']} | mes {o['mes']}")
print("== MES:", {k: v for k, v in out["mes"].items() if k != "dias"})
for k, v in cal.items(): print("  ", k, v)
