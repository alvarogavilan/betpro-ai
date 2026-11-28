"""Quinielas diarias a ciegas (walk-forward) de fútbol, 22 ligas, agosto-noviembre 2026.

Cada día D se hace la quiniela SOLO con información anterior a D:
  - cuotas prepartido de Bet365 / media del mercado (publicadas antes del partido);
  - historial de los equipos hasta el día anterior (temporadas 2025-26 y 2026-27).
Los resultados se cruzan solo al final. Apuesta: 100 € por pronóstico.

Mercados: gol en la 1ª parte, más de 1.5, más/menos de 2.5, ambos marcan, gana el favorito,
doble oportunidad del favorito. Cuota real de Bet365 cuando existe en los datos (1X2, más/menos 2.5);
en el resto, cuota estimada = 1 / (probabilidad del mercado x 1.06), es decir, la que pondría la casa.

Uso: python3 -I quinielas_futbol.py <carpeta_csv> <desde AAAA-MM-DD> <hasta AAAA-MM-DD> <salida.json>
"""
import csv, glob, json, math, os, sys
from collections import defaultdict, deque
from datetime import datetime

DATA, DESDE, HASTA, OUT = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
MARGEN = 1.06
TOP = 10  # pronósticos por mercado y día (la «quiniela»)
LIGA = {"E0": "Premier League", "E1": "Championship", "E2": "League One", "E3": "League Two", "EC": "National League", "SC0": "Escocia 1",
        "SC1": "Escocia 2", "SC2": "Escocia 3", "SC3": "Escocia 4", "D1": "Bundesliga", "D2": "2. Bundesliga", "I1": "Serie A", "I2": "Serie B",
        "SP1": "LaLiga", "SP2": "Segunda", "F1": "Ligue 1", "F2": "Ligue 2", "N1": "Eredivisie", "B1": "Bélgica", "P1": "Portugal", "T1": "Turquía", "G1": "Grecia"}

def f(x):
    try:
        v = float(x); return v if v > 1 else None
    except (TypeError, ValueError):
        return None

rows = []
for path in glob.glob(os.path.join(DATA, "*_2526.csv")) + glob.glob(os.path.join(DATA, "*_2627.csv")):
    with open(path, encoding="utf-8-sig", errors="replace") as fh:
        for r in csv.DictReader(fh):
            try:
                d = datetime.strptime(r["Date"], "%d/%m/%Y")
                g = [int(r[k]) for k in ("FTHG", "FTAG", "HTHG", "HTAG")]
            except (KeyError, ValueError):
                continue
            rows.append(dict(div=r["Div"], date=d, home=r["HomeTeam"], away=r["AwayTeam"], fh=g[0], fa=g[1], hh=g[2], ha=g[3],
                             B365H=f(r.get("B365H")), B365D=f(r.get("B365D")), B365A=f(r.get("B365A")),
                             AvgH=f(r.get("AvgH")) or f(r.get("B365H")), AvgD=f(r.get("AvgD")) or f(r.get("B365D")), AvgA=f(r.get("AvgA")) or f(r.get("B365A")),
                             O=f(r.get("B365>2.5")), U=f(r.get("B365<2.5")), AO=f(r.get("Avg>2.5")) or f(r.get("B365>2.5")), AU=f(r.get("Avg<2.5")) or f(r.get("B365<2.5"))))
rows.sort(key=lambda r: (r["date"], r["div"], r["home"]))

def pois(l, k): return math.exp(-l) * l ** k / math.factorial(k)

def lam_from(o, u):
    if not o or not u: return None
    p = (1 / o) / (1 / o + 1 / u); lo, hi = 0.2, 7.0
    for _ in range(50):
        m = (lo + hi) / 2
        if 1 - math.exp(-m) * (1 + m + m * m / 2) < p: lo = m
        else: hi = m
    return (lo + hi) / 2

def split(lam, pH):
    lo, hi = 0.02, 0.98
    for _ in range(30):
        s = (lo + hi) / 2; lh, la = lam * s, lam * (1 - s)
        ph = sum(pois(lh, i) * pois(la, j) for i in range(10) for j in range(10) if i > j)
        if ph < pH: lo = s
        else: hi = s
    return lam * (lo + hi) / 2, lam * (1 - (lo + hi) / 2)

hist = defaultdict(lambda: deque(maxlen=20))  # equipo -> últimos 20 partidos
desde, hasta = datetime.strptime(DESDE, "%Y-%m-%d"), datetime.strptime(HASTA, "%Y-%m-%d")
cands = []  # todos los pronósticos posibles de cada partido
for r in rows:
    if desde <= r["date"] <= hasta and r["AO"] and r["AU"] and r["AvgH"] and r["AvgD"] and r["AvgA"]:
        lam = lam_from(r["AO"], r["AU"])
        s = 1 / r["AvgH"] + 1 / r["AvgD"] + 1 / r["AvgA"]
        pH, pD, pA = (1 / r["AvgH"]) / s, (1 / r["AvgD"]) / s, (1 / r["AvgA"]) / s
        lh, la = split(lam, pH)
        # Historial (solo partidos anteriores): % con gol en 1ª parte, ambos marcan
        hh, ha = list(hist[r["home"]]), list(hist[r["away"]])
        def rate(lst, k): return sum(x[k] for x in lst) / len(lst) if len(lst) >= 8 else None
        g1 = [x for x in (rate(hh, "g1"), rate(ha, "g1")) if x is not None]
        bt = [x for x in (rate(hh, "btts"), rate(ha, "btts")) if x is not None]
        p1_mkt = 1 - math.exp(-0.45 * lam)
        p1 = 0.8 * p1_mkt + 0.2 * (sum(g1) / len(g1)) if g1 else p1_mkt
        pbtts_mkt = (1 - math.exp(-lh)) * (1 - math.exp(-la))
        pbtts = 0.8 * pbtts_mkt + 0.2 * (sum(bt) / len(bt)) if bt else pbtts_mkt
        po = (1 / r["AO"]) / (1 / r["AO"] + 1 / r["AU"])
        fav = "H" if pH >= pA else "A"
        pfav = max(pH, pA)
        y = dict(g1=r["hh"] + r["ha"] > 0, o15=r["fh"] + r["fa"] >= 2, o25=r["fh"] + r["fa"] >= 3, u25=r["fh"] + r["fa"] <= 2,
                 btts=r["fh"] > 0 and r["fa"] > 0, fav=(r["fh"] > r["fa"]) if fav == "H" else (r["fa"] > r["fh"]),
                 dc=(r["fh"] >= r["fa"]) if fav == "H" else (r["fa"] >= r["fh"]))
        favodd = r["B365H"] if fav == "H" else r["B365A"]
        dcodd = (1 / (1 / r["B365H"] + 1 / r["B365D"]) if fav == "H" else 1 / (1 / r["B365A"] + 1 / r["B365D"])) if r["B365H"] and r["B365D"] and r["B365A"] else None
        base = dict(dia=r["date"].strftime("%Y-%m-%d"), liga=LIGA.get(r["div"], r["div"]), partido=f"{r['home']} - {r['away']}",
                    ht=f"{r['hh']}-{r['ha']}", ft=f"{r['fh']}-{r['fa']}")
        mk = [
            ("Gol en la 1ª parte", p1, 1 / (p1_mkt * MARGEN), False, y["g1"]),
            ("Más de 1.5 goles", 1 - math.exp(-lam) * (1 + lam), 1 / ((1 - math.exp(-lam) * (1 + lam)) * MARGEN), False, y["o15"]),
            ("Más de 2.5 goles", po, r["O"], True, y["o25"]),
            ("Menos de 2.5 goles", 1 - po, r["U"], True, y["u25"]),
            ("Ambos marcan", pbtts, 1 / (pbtts_mkt * MARGEN), False, y["btts"]),
            ("Gana el favorito", pfav, favodd, True, y["fav"]),
            ("Doble oportunidad del favorito", pfav + pD, dcodd, True, y["dc"]),
        ]
        for nombre, p, odd, real, ok in mk:
            if odd and odd > 1:
                cands.append(dict(base, mercado=nombre, prob=round(p, 3), cuota=round(odd, 2), cuotaReal=real, acierto=bool(ok)))
    # Solo ahora el partido entra en el historial (para días siguientes)
    for t, gf, ga in ((r["home"], r["fh"], r["fa"]), (r["away"], r["fa"], r["fh"])):
        hist[t].append(dict(g1=int(r["hh"] + r["ha"] > 0), btts=int(r["fh"] > 0 and r["fa"] > 0)))

# Quiniela diaria: los TOP pronósticos más probables de cada mercado y día; variante "tu rango" 1.40-1.60.
def quiniela(filtro):
    by = defaultdict(list)
    for c in cands:
        if filtro(c): by[(c["dia"], c["mercado"])].append(c)
    picks = []
    for k, lst in by.items():
        picks += sorted(lst, key=lambda c: -c["prob"])[:TOP]
    return picks

def resumen(picks):
    out = {}
    for m in sorted(set(p["mercado"] for p in picks)):
        ps = [p for p in picks if p["mercado"] == m]
        w = sum(p["acierto"] for p in ps)
        ben = sum((p["cuota"] - 1) * 100 if p["acierto"] else -100 for p in ps)
        meses = defaultdict(lambda: [0, 0, 0.0])
        for p in ps:
            x = meses[p["dia"][:7]]; x[0] += 1; x[1] += p["acierto"]; x[2] += (p["cuota"] - 1) * 100 if p["acierto"] else -100
        out[m] = dict(apuestas=len(ps), aciertos=w, pct=round(100 * w / len(ps), 1), cuotaMedia=round(sum(p["cuota"] for p in ps) / len(ps), 2),
                      beneficio=round(ben), roi=round(ben / (100 * len(ps)) * 100, 1), cuotaReal=ps[0]["cuotaReal"],
                      meses={k: dict(apuestas=v[0], pct=round(100 * v[1] / v[0], 1), beneficio=round(v[2])) for k, v in sorted(meses.items())})
    return out

todas = quiniela(lambda c: True)
rango = quiniela(lambda c: 1.40 <= c["cuota"] <= 1.60)
res = dict(desde=DESDE, hasta=HASTA, partidos=len({(c['dia'], c['partido']) for c in cands}), apuestaPorPronostico=100, top=TOP,
           mercados=resumen(todas), rango140_160=resumen(rango),
           ejemplo={d: sorted([p for p in todas if p["dia"] == d], key=lambda p: (p["mercado"], -p["prob"])) for d in sorted({p["dia"] for p in todas})[-3:]})
json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1)
print("partidos:", res["partidos"])
for t, R in (("TODAS (10 más probables por mercado y día)", res["mercados"]), ("SOLO CUOTAS 1.40-1.60", res["rango140_160"])):
    print("==", t)
    for m, v in R.items():
        print(f"  {m:32s} {v['apuestas']:5d} apuestas · acierto {v['pct']:5.1f}% · cuota media {v['cuotaMedia']:.2f}{'' if v['cuotaReal'] else '*'} · beneficio {v['beneficio']:+8d} € · ROI {v['roi']:+.1f}%")
