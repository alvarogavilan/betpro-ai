"""Búsqueda masiva de patrones en fútbol con validación fuera de muestra.

Entrenamiento: 1 ago 2024 - 30 nov 2025 (aquí se buscan los patrones).
Prueba a ciegas: 1 dic 2025 - 25 nov 2026 (aquí solo se aplican los patrones elegidos).
Solo mercados con cuota REAL de Bet365 en los datos: 1, X, 2, más/menos 2.5, hándicap asiático local/visitante.
Patrón = ámbito (todas / liga / equipo local / equipo visitante) x mercado x franja de cuota x tipo de partido (goles esperados).
Uso: python3 -I patrones_futbol.py <carpeta_csv> <salida.json>
"""
import csv, glob, json, math, os, sys
from collections import defaultdict
from datetime import datetime

DATA, OUT = sys.argv[1], sys.argv[2]
TRAIN_END, TEST_START, TEST_END = datetime(2025, 11, 30), datetime(2025, 12, 1), datetime(2026, 11, 25)

def f(x):
    try:
        v = float(x); return v if v > 1 else None
    except (TypeError, ValueError):
        return None

rows = []
for path in glob.glob(os.path.join(DATA, "*_2[456]2[567].csv")):
    with open(path, encoding="utf-8-sig", errors="replace") as fh:
        for r in csv.DictReader(fh):
            try:
                d = datetime.strptime(r["Date"], "%d/%m/%Y" if len(r["Date"]) == 10 else "%d/%m/%y")
                fh_, fa = int(r["FTHG"]), int(r["FTAG"])
            except (KeyError, ValueError):
                continue
            try: ahh = float(r.get("AHh") or "")
            except ValueError: ahh = None
            rows.append(dict(div=r["Div"], date=d, home=r["HomeTeam"], away=r["AwayTeam"], fh=fh_, fa=fa,
                             H=f(r.get("B365H")), D=f(r.get("B365D")), A=f(r.get("B365A")), O=f(r.get("B365>2.5")), U=f(r.get("B365<2.5")),
                             AHh=ahh, AHH=f(r.get("B365AHH")), AHA=f(r.get("B365AHA")), AO=f(r.get("Avg>2.5")), AU=f(r.get("Avg<2.5"))))

def ah_ret(margin, line, odd):
    """Beneficio por 1 unidad en hándicap asiático (líneas de cuarto repartidas)."""
    parts = [line] if abs(line * 4) % 2 == 0 else [line - 0.25, line + 0.25]
    tot = 0.0
    for l in parts:
        x = margin + l
        tot += (odd - 1) if x > 0 else (-1 if x < 0 else 0)
    return tot / len(parts)

def lam_band(r):
    o, u = r["AO"] or r["O"], r["AU"] or r["U"]
    if not o or not u: return "?"
    p = (1 / o) / (1 / o + 1 / u)
    return "pocos goles" if p < 0.45 else ("normal" if p < 0.58 else "muchos goles")

BANDS = [(1.0, 1.3), (1.3, 1.5), (1.5, 1.7), (1.7, 2.0), (2.0, 2.6), (2.6, 4.0), (4.0, 50)]
def band(o): return next((f"{a:.1f}-{b:.1f}" for a, b in BANDS if a <= o < b), None)

def bets_of(r):
    """(mercado, cuota, beneficio por 1 unidad, acierto)"""
    out = []
    m = r["fh"] - r["fa"]; g = r["fh"] + r["fa"]
    if r["H"]: out.append(("1 (gana local)", r["H"], (r["H"] - 1) if m > 0 else -1, m > 0))
    if r["D"]: out.append(("X (empate)", r["D"], (r["D"] - 1) if m == 0 else -1, m == 0))
    if r["A"]: out.append(("2 (gana visitante)", r["A"], (r["A"] - 1) if m < 0 else -1, m < 0))
    if r["O"]: out.append(("Más de 2.5", r["O"], (r["O"] - 1) if g > 2 else -1, g > 2))
    if r["U"]: out.append(("Menos de 2.5", r["U"], (r["U"] - 1) if g < 3 else -1, g < 3))
    if r["AHh"] is not None and r["AHH"]:
        x = ah_ret(m, r["AHh"], r["AHH"]); out.append((f"Hándicap local {r['AHh']:+g}", r["AHH"], x, x > 0))
    if r["AHh"] is not None and r["AHA"]:
        x = ah_ret(-m, -r["AHh"], r["AHA"]); out.append((f"Hándicap visitante {-r['AHh']:+g}", r["AHA"], x, x > 0))
    return out

def mk_family(m):  # agrupa todos los hándicaps en dos familias
    return "Hándicap local" if m.startswith("Hándicap local") else ("Hándicap visitante" if m.startswith("Hándicap visitante") else m)

def keys(r, mercado, cuota):
    b, lb, fam = band(cuota), lam_band(r), mk_family(mercado)
    ks = []
    for scope in (("todas",), ("liga", r["div"]), ("local", r["home"]), ("visitante", r["away"])):
        for useb in (False, True):
            for usel in (False, True):
                ks.append((scope, fam, b if useb else "*", lb if usel else "*"))
    return ks

train, test = defaultdict(lambda: [0, 0, 0.0]), defaultdict(list)
n_rows = 0
for r in rows:
    if r["date"] > TEST_END: continue
    for mercado, cuota, ret, ok in bets_of(r):
        for k in keys(r, mercado, cuota):
            if r["date"] <= TRAIN_END:
                s = train[k]; s[0] += 1; s[1] += ok; s[2] += ret
            elif r["date"] >= TEST_START:
                test[k].append((r["date"].strftime("%Y-%m"), ret, ok, mercado, cuota, f"{r['home']} - {r['away']}", r["div"]))
    n_rows += 1

def z(n, profit, avg_odds):  # aproximación: desviación típica del beneficio por apuesta ~ cuota media x sqrt(p(1-p))
    sd = max(0.3, avg_odds * 0.5)
    return profit / (sd * math.sqrt(n))

combos = len(train)
cands = []
for k, (n, w, p) in train.items():
    scope = k[0][0]
    min_n = 40 if scope in ("todas", "liga") else 15
    if n < min_n: continue
    roi = p / n
    hit = w / n
    cands.append(dict(k=k, n=n, hit=hit, roi=roi, z=z(n, p, 2.0)))

# Dos criterios: (A) «casi nunca falla»: acierto >= 85 % y ROI > 0; (B) «más rentable»: ROI >= 15 % y z >= 3 (sobrevive a muchas pruebas).
def pick(cr):
    sel = [c for c in cands if cr(c)]
    sel.sort(key=lambda c: -c["z"])
    return sel

A = pick(lambda c: c["hit"] >= 0.85 and c["roi"] > 0.0)
B = pick(lambda c: c["roi"] >= 0.15 and c["z"] >= 3.0)

def label(k):
    scope, fam, b, lb = k
    s = {"todas": "Todas las ligas", "liga": f"Liga {scope[-1]}", "local": f"{scope[-1]} en casa", "visitante": f"{scope[-1]} fuera"}[scope[0]]
    return f"{s} · {fam}" + (f" · cuota {b}" if b != "*" else "") + (f" · {lb}" if lb != "*" else "")

def evaluate(sel, max_pat=40):
    """Aplica los patrones elegidos en la prueba. Si un partido entra en varios, se apuesta una sola vez por mercado."""
    used = set(); bets = []
    pats = []
    for c in sel[:max_pat]:
        tb = test.get(c["k"], [])
        pats.append(dict(patron=label(c["k"]), entreno=dict(apuestas=c["n"], acierto=round(100 * c["hit"], 1), roi=round(100 * c["roi"], 1)),
                         prueba=dict(apuestas=len(tb), acierto=round(100 * sum(x[2] for x in tb) / len(tb), 1) if tb else None,
                                     beneficio=round(100 * sum(x[1] for x in tb)))))
        for x in tb:
            key = (x[5], x[0], x[3])
            if key in used: continue
            used.add(key); bets.append(x)
    meses = defaultdict(lambda: [0, 0, 0.0])
    for mes, ret, ok, *_ in bets:
        m = meses[mes]; m[0] += 1; m[1] += ok; m[2] += ret * 100
    tot = sum(b[1] for b in bets) * 100
    return dict(patrones=pats, apuestas=len(bets), acierto=round(100 * sum(b[2] for b in bets) / len(bets), 1) if bets else None,
                beneficio=round(tot), roi=round(tot / (100 * len(bets)) * 100, 1) if bets else None,
                meses={k: dict(apuestas=v[0], acierto=round(100 * v[1] / v[0], 1), beneficio=round(v[2])) for k, v in sorted(meses.items())})

res = dict(partidos=n_rows, combinacionesProbadas=combos, entrenamiento="2024-08-01..2025-11-30", prueba="2025-12-01..2026-11-25",
           casiNuncaFalla=evaluate(A), masRentables=evaluate(B), nCasiNunca=len(A), nRentables=len(B))
json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1)
print(f"partidos {n_rows} · combinaciones probadas {combos}")
for name in ("casiNuncaFalla", "masRentables"):
    v = res[name]
    print(f"== {name}: {res['nCasiNunca' if name=='casiNuncaFalla' else 'nRentables']} patrones en entreno; prueba: {v['apuestas']} apuestas, acierto {v['acierto']}%, beneficio {v['beneficio']} €, ROI {v['roi']}%")
    for m, x in v["meses"].items(): print(f"   {m}: {x['apuestas']} apuestas, {x['acierto']}%, {x['beneficio']:+d} €")
    for p in v["patrones"][:12]: print("   ", p["patron"], "| entreno", p["entreno"], "| prueba", p["prueba"])
