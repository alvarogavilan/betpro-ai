"""Backtest walk-forward de mercados de gol (BetPro).

Regla de oro: para cada partido solo se usa información anterior a su fecha
(historial de los equipos, cara a cara y cuotas prepartido). El resultado del
partido solo se mira DESPUÉS de tomar la decisión, para puntuarla.

Mercados:
  A) Gol en la 1ª parte (más de 0.5 goles al descanso), prepartido.
  B) Partido 0-0 al descanso -> gol en la 2ª parte (directo, típicamente @1.40-1.60).

Datos: CSV gratuitos de football-data.co.uk (22 ligas, 3 temporadas).
Uso: python3 -I backtest_goles.py <carpeta_csv> <inicio_test AAAA-MM-DD> <salida.json>
"""
import csv, glob, json, math, os, sys
from collections import defaultdict, deque
from datetime import datetime

DATA, TEST_START, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
TEST_START = datetime.strptime(TEST_START, "%Y-%m-%d")
N_HIST = 40          # partidos por equipo
MIN_HIST = 20        # sin este mínimo no hay apuesta
MARGIN = 0.06        # margen estimado de la casa en estos mercados

LEAGUE = {"E0":"Inglaterra 1","E1":"Inglaterra 2","E2":"Inglaterra 3","E3":"Inglaterra 4","EC":"Inglaterra 5",
 "SC0":"Escocia 1","SC1":"Escocia 2","SC2":"Escocia 3","SC3":"Escocia 4","D1":"Alemania 1","D2":"Alemania 2",
 "I1":"Italia 1","I2":"Italia 2","SP1":"España 1","SP2":"España 2","F1":"Francia 1","F2":"Francia 2",
 "N1":"Países Bajos 1","B1":"Bélgica 1","P1":"Portugal 1","T1":"Turquía 1","G1":"Grecia 1"}

def fnum(x):
    try:
        v = float(x); return v if v > 1.0 else None
    except (TypeError, ValueError):
        return None

def parse_date(s):
    for f in ("%d/%m/%Y", "%d/%m/%y"):
        try: return datetime.strptime(s, f)
        except ValueError: pass
    return None

rows = []
for path in glob.glob(os.path.join(DATA, "*_*.csv")):
    if os.path.basename(path).startswith("new_"): continue
    with open(path, encoding="utf-8-sig", errors="replace") as fh:
        for r in csv.DictReader(fh):
            d = parse_date(r.get("Date", ""))
            try:
                fthg, ftag, hthg, htag = (int(r[k]) for k in ("FTHG","FTAG","HTHG","HTAG"))
            except (KeyError, ValueError, TypeError):
                continue
            if not d: continue
            over = fnum(r.get("Avg>2.5")) or fnum(r.get("B365>2.5"))
            under = fnum(r.get("Avg<2.5")) or fnum(r.get("B365<2.5"))
            rows.append(dict(div=r.get("Div"), date=d, home=r["HomeTeam"], away=r["AwayTeam"],
                             fthg=fthg, ftag=ftag, hthg=hthg, htag=htag, o25=over, u25=under))
rows.sort(key=lambda r: (r["date"], r["div"], r["home"]))

def poisson_over25(lam):
    p = math.exp(-lam) * (1 + lam + lam * lam / 2)
    return 1 - p

def market_lambda(o, u):
    """Goles totales esperados que implican las cuotas Más/Menos 2.5 (sin margen)."""
    if not o or not u: return None
    p = (1 / o) / (1 / o + 1 / u)
    lo, hi = 0.2, 7.0
    for _ in range(50):
        mid = (lo + hi) / 2
        if poisson_over25(mid) < p: lo = mid
        else: hi = mid
    return (lo + hi) / 2

hist = defaultdict(lambda: deque(maxlen=N_HIST))   # equipo -> partidos previos
h2h = defaultdict(lambda: deque(maxlen=10))         # pareja -> partidos previos

def team_profile(team):
    h = hist[team]
    if len(h) < MIN_HIST: return None
    n = len(h)
    return dict(n=n,
        f1=sum(x["f1"] for x in h)/n, a1=sum(x["a1"] for x in h)/n,
        f2=sum(x["f2"] for x in h)/n, a2=sum(x["a2"] for x in h)/n,
        g1pct=sum(1 for x in h if x["f1"]+x["a1"]>0)/n,
        g2pct=sum(1 for x in h if x["f2"]+x["a2"]>0)/n,
        g2_after00=[x["f2"]+x["a2"]>0 for x in h if x["f1"]+x["a1"]==0])

# Parámetros que se ajustan SOLO con el tramo de entrenamiento (antes de TEST_START).
records = []
for r in rows:
    hp, ap = team_profile(r["home"]), team_profile(r["away"])
    lam_m = market_lambda(r["o25"], r["u25"])
    key = tuple(sorted((r["home"], r["away"])))
    if hp and ap and lam_m:
        hist1 = (hp["f1"] + ap["a1"]) / 2 + (ap["f1"] + hp["a1"]) / 2   # goles 1ª parte esperados por historial
        hist2 = (hp["f2"] + ap["a2"]) / 2 + (ap["f2"] + hp["a2"]) / 2
        hh = list(h2h[key])
        h2h1 = sum(x[0] for x in hh) / len(hh) if hh else None
        h2h2 = sum(x[1] for x in hh) / len(hh) if hh else None
        a00 = hp["g2_after00"] + ap["g2_after00"]
        records.append(dict(r=r, lam_m=lam_m, hist1=hist1, hist2=hist2, h2h1=h2h1, h2h2=h2h2, nh2h=len(hh),
            pct1=(hp["g1pct"] + ap["g1pct"]) / 2, pct2=(hp["g2pct"] + ap["g2pct"]) / 2,
            after00=(sum(a00) / len(a00)) if len(a00) >= 8 else None,
            y1=int(r["hthg"] + r["htag"] > 0), ht00=(r["hthg"] + r["htag"] == 0),
            y2=int((r["fthg"] - r["hthg"]) + (r["ftag"] - r["htag"]) > 0)))
    # Solo ahora, tras decidir, el partido entra en el historial.
    f1h, f1a = r["hthg"], r["htag"]
    hist[r["home"]].append(dict(f1=f1h, a1=f1a, f2=r["fthg"]-f1h, a2=r["ftag"]-f1a))
    hist[r["away"]].append(dict(f1=f1a, a1=f1h, f2=r["ftag"]-f1a, a2=r["fthg"]-f1h))
    h2h[key].append((r["hthg"] + r["htag"], (r["fthg"]-r["hthg"]) + (r["ftag"]-r["htag"])))

train = [x for x in records if x["r"]["date"] < TEST_START]
test = [x for x in records if x["r"]["date"] >= TEST_START]

def fit_share(xs, yk, lk):
    """Encuentra el factor k tal que P = 1-exp(-k*lambda) acierta la media del entrenamiento."""
    best, err = 0.45, 9
    for i in range(10, 120):
        k = i / 100
        e = abs(sum(1 - math.exp(-k * x[lk]) for x in xs) / len(xs) - sum(x[yk] for x in xs) / len(xs))
        if e < err: best, err = k, e
    return best

# Mercado A: cuota estimada de la casa = solo información de mercado (lambda prepartido).
kA_m = fit_share(train, "y1", "lam_m")
trB = [x for x in train if x["ht00"]]
kB_m = fit_share(trB, "y2", "lam_m")

def model_lambda(x, which):
    if which == "A":
        base = 0.5 * kA_m * x["lam_m"] + 0.5 * x["hist1"]
        if x["h2h1"] is not None: base = (base * 6 + x["h2h1"] * min(x["nh2h"], 4)) / (6 + min(x["nh2h"], 4))
        return base
    base = 0.5 * kB_m * x["lam_m"] + 0.5 * x["hist2"] * 0.85
    if x["after00"] is not None:
        p00 = min(0.97, max(0.3, x["after00"]))
        base = 0.7 * base + 0.3 * (-math.log(1 - p00))
    return base

def calib(xs, which, yk):
    """Escala final del modelo ajustada solo con entrenamiento."""
    best, err = 1.0, 9
    for i in range(60, 160):
        s = i / 100
        e = abs(sum(1 - math.exp(-s * model_lambda(x, which)) for x in xs) / len(xs) - sum(x[yk] for x in xs) / len(xs))
        if e < err: best, err = s, e
    return best

sA, sB = calib(train, "A", "y1"), calib(trB, "B", "y2")

def evaluate(xs, which, yk, kmk, scale, lo=1.40, hi=1.60, min_edge=0.03, min_prob=0.0):
    bets, buckets = [], defaultdict(lambda: [0, 0])
    for x in xs:
        p_mod = 1 - math.exp(-scale * model_lambda(x, which))
        p_mkt = 1 - math.exp(-kmk * x["lam_m"])
        odds = round(1 / min(0.99, p_mkt * (1 + MARGIN)), 2)   # cuota estimada de Bet365
        b = min(95, int(p_mod * 20) * 5)
        buckets[b][0] += 1; buckets[b][1] += x[yk]
        if lo <= odds <= hi and p_mod * odds - 1 >= min_edge and p_mod >= min_prob:
            bets.append(dict(date=x["r"]["date"].strftime("%Y-%m-%d"), liga=LEAGUE.get(x["r"]["div"], x["r"]["div"]),
                             partido=f'{x["r"]["home"]} - {x["r"]["away"]}', prob=round(p_mod, 3), cuota=odds,
                             ok=bool(x[yk]), ht=f'{x["r"]["hthg"]}-{x["r"]["htag"]}', ft=f'{x["r"]["fthg"]}-{x["r"]["ftag"]}'))
    n = len(bets); w = sum(b["ok"] for b in bets)
    profit = sum((b["cuota"] - 1) if b["ok"] else -1 for b in bets)
    # Racha de fallos más larga y peor caída (en unidades)
    streak = worst = run = peak = cum = dd = 0
    for b in sorted(bets, key=lambda b: b["date"]):
        cum += (b["cuota"] - 1) if b["ok"] else -1
        peak = max(peak, cum); dd = max(dd, peak - cum)
        run = 0 if b["ok"] else run + 1; worst = max(worst, run)
    avg_odds = sum(b["cuota"] for b in bets) / n if n else 0
    cal = [dict(desde=k/100, hasta=(k+5)/100, n=v[0], acierto=round(v[1]/v[0], 3)) for k, v in sorted(buckets.items()) if v[0] >= 30]
    return dict(apuestas=n, aciertos=w, pct=round(w/n, 3) if n else None, cuota_media=round(avg_odds, 2),
                pct_necesario=round(1/avg_odds, 3) if n else None, beneficio_u=round(profit, 2),
                roi=round(profit/n, 3) if n else None, peor_racha_fallos=worst, peor_caida_u=round(dd, 2),
                calibracion=cal, muestra=sorted(bets, key=lambda b: b["date"])[-15:])

testB = [x for x in test if x["ht00"]]
res = dict(
    datos=dict(partidos=len(rows), con_historial=len(records), entrenamiento=len(train), test=len(test),
               test_desde=TEST_START.strftime("%Y-%m-%d"), test_hasta=max(x["r"]["date"] for x in test).strftime("%Y-%m-%d")),
    A_gol_1a_parte=dict(
        base_real_test=round(sum(x["y1"] for x in test)/len(test), 3),
        filtro_normal=evaluate(test, "A", "y1", kA_m, sA),
        filtro_estricto=evaluate(test, "A", "y1", kA_m, sA, min_edge=0.08, min_prob=0.68)),
    B_gol_2a_parte_tras_00=dict(
        partidos_00=len(testB), base_real_test=round(sum(x["y2"] for x in testB)/len(testB), 3),
        filtro_normal=evaluate(testB, "B", "y2", kB_m, sB),
        filtro_estricto=evaluate(testB, "B", "y2", kB_m, sB, min_edge=0.08, min_prob=0.68)),
    parametros=dict(N_HIST=N_HIST, MIN_HIST=MIN_HIST, margen=MARGIN, kA_m=kA_m, kB_m=kB_m, sA=sA, sB=sB))
with open(OUT, "w") as fh: json.dump(res, fh, ensure_ascii=False, indent=1)
for k in ("A_gol_1a_parte", "B_gol_2a_parte_tras_00"):
    for f in ("filtro_normal", "filtro_estricto"):
        v = res[k][f]; print(k, f, {kk: v[kk] for kk in ("apuestas","aciertos","pct","cuota_media","pct_necesario","beneficio_u","roi","peor_racha_fallos","peor_caida_u")})
print(res["datos"], res["parametros"])
print("calib A", res["A_gol_1a_parte"]["filtro_normal"]["calibracion"])
print("calib B", res["B_gol_2a_parte_tras_00"]["filtro_normal"]["calibracion"])
