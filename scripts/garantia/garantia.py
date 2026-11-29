"""«Garantía de éxito»: dos pruebas con cuotas reales, apostando 100 € cada vez, 2019-2026 (22 ligas).

1) Lo casi seguro: favoritos aplastantes en Bet365 (1X2) y doble oportunidad del favorito, por franja de cuota.
   Se mide acierto, beneficio, peor racha y beneficio mes a mes.
2) Surebets Bet365 + Betfair Exchange (las casas del usuario): cuando apostar a todos los resultados entre las dos
   deja beneficio pase lo que pase (con un 5 % de comisión del Exchange sobre lo ganado). También con Pinnacle.
Uso: python3 -I garantia.py <carpeta_csv> <salida.json>
"""
import csv, glob, json, os, sys
from collections import defaultdict
from datetime import datetime
from itertools import product

DATA, OUT = sys.argv[1], sys.argv[2]
COM = 0.05

def f(x):
    try:
        v = float(x); return v if v > 1 else None
    except (TypeError, ValueError):
        return None

def fecha(s):
    for fmt in ("%d/%m/%Y", "%d/%m/%y"):
        try: return datetime.strptime(s, fmt)
        except ValueError: pass

rows = []
for path in glob.glob(os.path.join(DATA, "*_*.csv")):
    b = os.path.basename(path)
    if b.startswith("new_") or b.split("_")[1][:4] not in {"1920", "2021", "2122", "2223", "2324", "2425", "2526", "2627"}: continue
    for r in csv.DictReader(open(path, encoding="utf-8-sig", errors="replace")):
        d = fecha(r.get("Date", ""))
        try: hg, ag = int(r["FTHG"]), int(r["FTAG"])
        except (KeyError, ValueError): continue
        if d: r["_d"], r["_hg"], r["_ag"] = d, hg, ag; rows.append(r)
rows.sort(key=lambda r: r["_d"])

# ---------- 1) Lo casi seguro ----------
BANDS = [(1.01, 1.10), (1.10, 1.20), (1.20, 1.30), (1.30, 1.45)]
casi = {}
for lo, hi in BANDS:
    for tipo in ("Gana el favorito", "Doble oportunidad del favorito"):
        bets = []
        for r in rows:
            H, D, A = f(r.get("B365H")), f(r.get("B365D")), f(r.get("B365A"))
            if not (H and D and A): continue
            fav = "H" if H <= A else "A"
            m = r["_hg"] - r["_ag"] if fav == "H" else r["_ag"] - r["_hg"]
            if tipo == "Gana el favorito":
                o, ok = (H if fav == "H" else A), m > 0
            else:
                o, ok = 1 / (1 / (H if fav == "H" else A) + 1 / D), m >= 0
            if lo <= o < hi: bets.append((r["_d"], o, ok))
        if not bets: continue
        n = len(bets); w = sum(b[2] for b in bets); prof = sum((b[1] - 1) * 100 if b[2] else -100 for b in bets)
        streak = run = 0; banca = pico = caida = 0.0; meses = defaultdict(lambda: [0, 0, 0.0])
        for d, o, ok in bets:
            g = (o - 1) * 100 if ok else -100
            banca += g; pico = max(pico, banca); caida = max(caida, pico - banca)
            run = 0 if ok else run + 1; streak = max(streak, run)
            mm = meses[d.strftime("%Y-%m")]; mm[0] += 1; mm[1] += ok; mm[2] += g
        casi[f"{tipo} · cuota {lo:.2f}-{hi:.2f}"] = dict(apuestas=n, acierto=round(100 * w / n, 2), fallos=n - w, cuotaMedia=round(sum(b[1] for b in bets) / n, 3),
            beneficio=round(prof), roi=round(prof / n, 2), peorCaida=round(caida), fallosSeguidosMax=streak,
            mesesPositivos=sum(1 for v in meses.values() if v[2] > 0), mesesTotales=len(meses),
            meses={k: dict(apuestas=v[0], fallos=v[0] - v[1], beneficio=round(v[2])) for k, v in sorted(meses.items())})

# ---------- 2) Surebets entre dos casas ----------
def exch(o):  # cuota efectiva del Exchange tras la comisión sobre lo ganado
    return 1 + (o - 1) * (1 - COM) if o else None

def surebet(odds_by_outcome):
    """odds_by_outcome: lista (por resultado) de [(casa, cuota)]. Devuelve el mejor reparto si hay surebet."""
    best = [max(opts, key=lambda x: x[1]) for opts in odds_by_outcome]
    inv = sum(1 / o for _, o in best)
    if inv < 1:
        return best, (1 / inv - 1)
    return None

sure = {}
for combo, cols in (("Bet365 + Betfair", ("B365", "BFE")), ("Bet365 + Pinnacle", ("B365", "PS"))):
    found = []
    for r in rows:
        for mercado, keys_ in (("1X2", ("H", "D", "A")), ("Más/Menos 2.5", (">2.5", "<2.5"))):
            opts = []
            for k in keys_:
                o = []
                for c in cols:
                    col = (c + k) if mercado == "1X2" else ({"PS": "P"}.get(c, c) + k)
                    v = f(r.get(col))
                    if v: o.append((c, exch(v) if c == "BFE" else v))
                opts.append(o)
            if not all(len(o) == len(cols) for o in opts): continue
            s = surebet(opts)
            if s:
                best, margen = s
                usa_dos = len({c for c, _ in best}) > 1
                if usa_dos and margen <= 0.15:  # descartamos errores de datos evidentes
                    found.append((r["_d"], r["Div"], f"{r['HomeTeam']} - {r['AwayTeam']}", mercado, best, margen))
    meses = defaultdict(lambda: [0, 0.0])
    for d, *_, m in found:
        x = meses[d.strftime("%Y-%m")]; x[0] += 1; x[1] += 100 * m
    total = sum(100 * x[-1] for x in found)
    sure[combo] = dict(surebets=len(found), beneficioTotal=round(total), beneficioMedio=round(100 * sum(x[-1] for x in found) / len(found), 2) if found else None,
                       meses={k: dict(surebets=v[0], beneficio=round(v[1])) for k, v in sorted(meses.items())},
                       ejemplos=[dict(fecha=d.strftime("%Y-%m-%d"), liga=dv, partido=p, mercado=mk, apuestas=[(c, round(o, 2)) for c, o in b], margen=round(100 * m, 2))
                                 for d, dv, p, mk, b, m in found[-10:]])

res = dict(partidos=len(rows), desde=rows[0]["_d"].strftime("%Y-%m-%d"), hasta=rows[-1]["_d"].strftime("%Y-%m-%d"), casiSeguro=casi, surebets=sure)
json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1)
print(f"partidos {res['partidos']} ({res['desde']} a {res['hasta']})")
print("== Lo casi seguro (100 € por apuesta, cuota real Bet365)")
for k, v in casi.items():
    print(f"  {k:52s} {v['apuestas']:5d} ap · acierto {v['acierto']:6.2f}% · fallos {v['fallos']:4d} · cuota {v['cuotaMedia']:.2f} · beneficio {v['beneficio']:+7d} € · ROI {v['roi']:+.2f}% · meses + {v['mesesPositivos']}/{v['mesesTotales']} · peor caída {v['peorCaida']} €")
print("== Surebets (beneficio garantizado, 100 € en total por surebet)")
for k, v in sure.items():
    print(f"  {k}: {v['surebets']} surebets · beneficio {v['beneficioTotal']} € · medio {v['beneficioMedio']} € por surebet")
    for e in v["ejemplos"][-3:]: print("     ", e)
