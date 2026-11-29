"""Apuestas EN DIRECTO simuladas minuto a minuto con el minuto real de cada gol (Transfermarkt, ~87.000 partidos, 2012-2026).

1) «Tu método»: partidos elegidos ANTES de empezar por la forma de los equipos (goles en 1ª parte de sus 10 últimos
   partidos). Si sigue 0-0, se entra cuando la cuota en directo de «gol en la 1ª parte» llega a 1.40-1.50
   (cuota estimada minuto a minuto, con un 6 % de margen de casa). Se gana si hay gol entre ese minuto y el descanso.
2) Búsqueda masiva de situaciones de directo: minuto x marcador x competición x forma de los equipos, mercados
   «gol antes del descanso», «algún gol más», «no habrá más de N goles más». Se buscan las que casi nunca fallan.
Validación: se elige con 2012-2021 y se comprueba a ciegas con 2022-2026.
Uso: python3 -I directo_minutos.py <carpeta_transfermarkt> <salida.json>
"""
import csv, json, math, os, sys
from collections import defaultdict, deque

DATA, OUT = sys.argv[1], sys.argv[2]
MARGEN = 1.06
comp = {r["competition_id"]: (r["name"].replace("-", " ").title(), r["country_name"], r["type"], r["sub_type"]) for r in csv.DictReader(open(os.path.join(DATA, "competitions.csv")))}
goles = defaultdict(list)
for r in csv.DictReader(open(os.path.join(DATA, "game_events.csv"))):
    if r["type"] == "Goals" and r["minute"].isdigit():
        goles[r["game_id"]].append((int(r["minute"]), r["club_id"]))
games = []
for g in csv.DictReader(open(os.path.join(DATA, "games.csv"))):
    try: hg, ag = int(g["home_club_goals"]), int(g["away_club_goals"])
    except ValueError: continue
    ev = sorted(goles.get(g["game_id"], []))
    ev90 = [e for e in ev if e[0] <= 90]
    if len(ev) != hg + ag: continue
    if sum(1 for e in ev if e[1] == g["home_club_id"]) != hg: continue   # el club del gol cuadra con el marcador
    if g["competition_type"] == "national_team_competition": continue
    games.append(dict(id=g["game_id"], fecha=g["date"], c=g["competition_id"], season=int(g["season"]), h=g["home_club_id"], a=g["away_club_id"],
                      ev=[(m, 1 if cl == g["home_club_id"] else 0) for m, cl in ev90], nombre=f'{g["home_club_name"]} - {g["away_club_name"]}'))
games.sort(key=lambda x: x["fecha"])

# ---- forma previa: últimos 10 partidos de cada club (todas las competiciones) ----
hist = defaultdict(lambda: deque(maxlen=10))
for x in games:
    H, A = hist[x["h"]], hist[x["a"]]
    if len(H) >= 5 and len(A) >= 5:
        # lam1T = media de (goles 1ª a favor + en contra) de ambos, y % de sus partidos con gol en la 1ª parte
        x["lam1T"] = (sum(t[0] for t in H) / len(H) + sum(t[0] for t in A) / len(A)) / 2
        x["pct1T"] = (sum(t[1] for t in H) + sum(t[1] for t in A)) / (len(H) + len(A))
        x["lamFT"] = (sum(t[2] for t in H) / len(H) + sum(t[2] for t in A) / len(A)) / 2
    g1 = sum(1 for m, _ in x["ev"] if m <= 45); gt = len(x["ev"])
    for club in (x["h"], x["a"]): hist[club].append((g1, g1 > 0, gt))

def banda_forma(p):
    return None if p is None else ("forma 1ª <55 %" if p < .55 else "forma 1ª 55-65 %" if p < .65 else "forma 1ª 65-75 %" if p < .75 else "forma 1ª 75 %+")
def tipo(c):
    t = comp.get(c, ("", "", "", ""))
    return {"domestic_league": "Ligas", "domestic_cup": "Copas nacionales (incluye equipos de categorías menores)"}.get(t[2], "Copas europeas y otras")
def nombre_comp(c):
    t = comp.get(c); return f"{t[1]} - {t[0]}" if t and t[1] else (t[0] if t else c)

def marcador(ev, minuto):
    return sum(1 for m, _ in ev if m <= minuto)

# ================= 1) Tu método: gol en la 1ª parte entrando en directo a 1.40-1.50 =================
def minuto_cuota(lam, objetivo):
    for m in range(0, 41):
        p = 1 - math.exp(-lam * (45 - m) / 45)
        if 1 / (p * MARGEN) >= objetivo: return m, round(1 / (p * MARGEN), 2)
    return None, None

metodo = defaultdict(lambda: dict(apuestas=0, aciertos=0, beneficio=0.0, meses=defaultdict(lambda: [0, 0, 0.0])))
curva_min = defaultdict(lambda: [0, 0])  # (periodo, forma, minuto) -> partidos 0-0 en ese minuto, con gol antes del descanso
for x in games:
    if "lam1T" not in x: continue
    per = "entreno" if x["season"] <= 2021 else "prueba"
    fb = banda_forma(x["pct1T"]); lam = -math.log(max(0.05, 1 - x["pct1T"]))  # lambda de la 1ª parte desde el % de forma
    for m in range(0, 41, 5):
        if marcador(x["ev"], m) == 0:
            k = curva_min[(per, fb, m)]; k[0] += 1; k[1] += any(m < mm <= 45 for mm, _ in x["ev"])
    for objetivo in (1.40, 1.44, 1.50):
        m, cuota = minuto_cuota(lam, objetivo)
        if m is None or marcador(x["ev"], m) > 0: continue   # si ya hubo gol, no se apuesta
        ok = any(m < mm <= 45 for mm, _ in x["ev"])
        for clave in ((per, objetivo, fb, "*"), (per, objetivo, fb, x["c"]), (per, objetivo, "*", "*"), (per, objetivo, "*", x["c"])):
            s = metodo[clave]; s["apuestas"] += 1; s["aciertos"] += ok; g = (cuota - 1) * 100 if ok else -100; s["beneficio"] += g
            mm_ = s["meses"][x["fecha"][:7]]; mm_[0] += 1; mm_[1] += ok; mm_[2] += g

def fmt(s, cuota_ref=None):
    n = s["apuestas"]; w = s["aciertos"]
    return dict(apuestas=n, aciertos=w, acierto=round(100 * w / n, 1) if n else None, fallaUnoDeCada=round(n / (n - w), 1) if n > w else None,
                cuotaMinima=round(n / w, 2) if w else None, beneficio=round(s["beneficio"]), roi=round(s["beneficio"] / n, 2) if n else None,
                mesesPositivos=sum(1 for v in s["meses"].values() if v[2] > 0), mesesTotales=len(s["meses"]))

res_metodo = {}
for objetivo in (1.40, 1.44, 1.50):
    fila = {}
    for fb in ("*", "forma 1ª <55 %", "forma 1ª 55-65 %", "forma 1ª 65-75 %", "forma 1ª 75 %+"):
        fila[fb if fb != "*" else "todos"] = {per: fmt(metodo[(per, objetivo, fb, "*")]) for per in ("entreno", "prueba")}
    res_metodo[f"cuota {objetivo:.2f}"] = fila
# por competición (forma 75 %+ y todos), con ranking a ciegas
por_comp = []
for c in {k[3] for k in metodo if k[3] != "*"}:
    for fb in ("*", "forma 1ª 75 %+", "forma 1ª 65-75 %"):
        tr, te = metodo.get(("entreno", 1.44, fb, c)), metodo.get(("prueba", 1.44, fb, c))
        if not tr or not te or tr["apuestas"] < 80 or te["apuestas"] < 40: continue
        por_comp.append(dict(competicion=nombre_comp(c), tipo=tipo(c), forma="todos" if fb == "*" else fb, entreno=fmt(tr), prueba=fmt(te)))
por_comp.sort(key=lambda o: -o["prueba"]["roi"])
curva = {}
for (per, fb, m), (n, w) in sorted(curva_min.items(), key=lambda kv: (kv[0][0], str(kv[0][1]), kv[0][2])):
    curva.setdefault(per, {}).setdefault(fb, {})[f"min {m}"] = dict(partidos00=n, golAntesDescanso=round(100 * w / n, 1), cuotaMinima=round(n / w, 2) if w else None)

# ================= 2) Búsqueda masiva de situaciones de directo =================
MERCADOS = []
sit = defaultdict(lambda: [0, 0]); sit_te = defaultdict(lambda: [0, 0]); apuestas_total = 0
for x in games:
    per_tr = x["season"] <= 2021
    fb = banda_forma(x.get("pct1T"))
    lf = x.get("lamFT"); lb = None if lf is None else ("forma goles <2.4" if lf < 2.4 else "forma goles 2.4-3.0" if lf < 3.0 else "forma goles 3.0+")
    for m in range(5, 90, 5):
        gs = marcador(x["ev"], m); rest = [mm for mm, _ in x["ev"] if mm > m]
        estado = f"min {m} · {gs} goles"
        mk = [("algún gol más en el partido", len(rest) > 0), ("como mucho 1 gol más", len(rest) <= 1), ("como mucho 2 goles más", len(rest) <= 2),
              ("como mucho 3 goles más", len(rest) <= 3)]
        if m < 45: mk.append(("gol antes del descanso", any(mm <= 45 for mm in rest)))
        if m < 45: mk.append(("como mucho 1 gol más antes del descanso", sum(1 for mm in rest if mm <= 45) <= 1))
        for mercado, ok in mk:
            for g1 in ("*", x["c"]):
                for g2 in ("*", fb or "?"):
                    for g3 in ("*", lb or "?"):
                        if "?" in (g2, g3): continue
                        k = (estado, mercado, g1, g2, g3); apuestas_total += 1
                        t = sit[k] if per_tr else sit_te[k]; t[0] += 1; t[1] += ok

def etiqueta(k):
    e, mk, c, f1, f2 = k
    return " · ".join([e, mk] + [x for x in (nombre_comp(c) if c != "*" else None, f1 if f1 != "*" else None, f2 if f2 != "*" else None) if x])
casi = []
for k, (n, w) in sit.items():
    if n < 300 or w / n < 0.97: continue
    tn, tw = sit_te.get(k, (0, 0))
    if tn < 150: continue
    casi.append(dict(situacion=etiqueta(k), entreno=dict(apuestas=n, acierto=round(100 * w / n, 2)), prueba=dict(apuestas=tn, fallos=tn - tw, acierto=round(100 * tw / tn, 2)),
                     fallaUnoDeCada=round(tn / (tn - tw)) if tn > tw else f"0 fallos en {tn}", cuotaMinima=round(tn / tw, 3)))
casi.sort(key=lambda o: (-o["prueba"]["acierto"], -o["prueba"]["apuestas"]))
# lo más útil: situaciones con cuota mínima entre 1.10 y 1.60 (cuota que sí se ofrece en directo) y estables
utiles = []
for k, (n, w) in sit.items():
    if n < 400: continue
    tn, tw = sit_te.get(k, (0, 0))
    if tn < 200: continue
    a, b = w / n, tw / tn
    if 0.66 <= b <= 0.92 and abs(a - b) <= 0.03:
        utiles.append(dict(situacion=etiqueta(k), entreno=round(100 * a, 1), prueba=round(100 * b, 1), apuestasPrueba=tn, cuotaMinima=round(1 / b, 2)))
utiles.sort(key=lambda o: -o["prueba"])

out = dict(partidos=len(games), conForma=sum(1 for x in games if "lam1T" in x), apuestasFicticiasSituaciones=apuestas_total,
           competiciones=len({x["c"] for x in games}), metodo=res_metodo, metodoPorCompeticion=por_comp, curvaMinuto=curva,
           casiNuncaFalla=casi[:80], utiles=utiles[:80])
json.dump(out, open(OUT, "w"), ensure_ascii=False, indent=1)
print(f"partidos {out['partidos']} · con forma {out['conForma']} · competiciones {out['competiciones']} · apuestas ficticias en situaciones {apuestas_total:,}")
for cuota, fila in res_metodo.items():
    print("== Tu método, entrar a", cuota)
    for fb, v in fila.items(): print(f"   {fb:18s} entreno {v['entreno']['apuestas']:6d} ap {v['entreno']['acierto']}% ROI {v['entreno']['roi']}% | PRUEBA {v['prueba']['apuestas']:6d} ap {v['prueba']['acierto']}% ROI {v['prueba']['roi']}% · benef {v['prueba']['beneficio']} € · cuota mín {v['prueba']['cuotaMinima']} · meses+ {v['prueba']['mesesPositivos']}/{v['prueba']['mesesTotales']}")
print("== Curva (prueba): % de gol antes del descanso si sigue 0-0")
for fb, d in curva["prueba"].items(): print("  ", fb, {k: v["golAntesDescanso"] for k, v in d.items()})
print("== Mejores competiciones a ciegas (cuota 1.44):")
for o in por_comp[:15]: print(f"   {o['competicion']} [{o['forma']}]: entreno {o['entreno']['acierto']}% ROI {o['entreno']['roi']} | prueba {o['prueba']['apuestas']} ap {o['prueba']['acierto']}% ROI {o['prueba']['roi']}")
print("== Peores:")
for o in por_comp[-6:]: print(f"   {o['competicion']} [{o['forma']}]: prueba {o['prueba']['apuestas']} ap {o['prueba']['acierto']}% ROI {o['prueba']['roi']}")
print("== Casi nunca falla en directo (top 20):")
for o in casi[:20]: print(f"   {o['situacion']}: {o['entreno']['acierto']}% -> {o['prueba']['acierto']}% ({o['prueba']['fallos']} fallos/{o['prueba']['apuestas']}) cuota mín {o['cuotaMinima']}")
print("== Útiles (cuota mínima 1.09-1.52, estables):")
for o in utiles[:20]: print(f"   {o['situacion']}: {o['entreno']}% -> {o['prueba']}% ({o['apuestasPrueba']}) cuota mín {o['cuotaMinima']}")
