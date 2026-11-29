"""Valor final con Bet365 + William Hill: todas las ligas con cuotas de esas casas, ganancias por año y por mes,
y cómo crece la banca si la apuesta sube con ella.

A) 22 ligas principales, 1X2, cuota de APERTURA: la mejor entre Bet365 y William Hill frente a Pinnacle sin margen.
B) 16 ligas extra (Argentina, Austria, Brasil, China, Dinamarca, Finlandia, Irlanda, Japón, México, Noruega,
   Polonia, Rumanía, Rusia, Suecia, Suiza, EE. UU.), 1X2, cuota de CIERRE de Bet365 frente al cierre de Pinnacle
   (William Hill no aparece; Bet365 solo desde 2025). Se aplica la misma regla del 3 %.
Periodo comparable: agosto 2020 - noviembre 2026.
Formas de apostar: 100 € fijos; 1 %, 2 % y 3 % de la banca (banca inicial 5.000 €); Kelly 1/4 con tope del 3 %.
Uso: python3 -I valor_final.py <carpeta_csv> <salida.json>
"""
import csv, glob, json, os, sys
from collections import defaultdict
from datetime import datetime
DATA, OUT = sys.argv[1:3]
def f(x):
    try: v = float(x); return v if v > 1 else None
    except (TypeError, ValueError): return None
def fecha(s):
    for fmt in ("%d/%m/%Y", "%d/%m/%y"):
        try: return datetime.strptime(s, fmt)
        except ValueError: pass
INI = datetime(2020, 8, 1)
A, Bx = [], []
for p in glob.glob(os.path.join(DATA, "*_*.csv")):
    b = os.path.basename(p)
    extra = b.startswith("new_")
    for r in csv.DictReader(open(p, encoding="utf-8-sig", errors="replace")):
        d = fecha(r.get("Date", ""))
        if not d: continue
        try:
            hg, ag = (int(r["HG"]), int(r["AG"])) if extra else (int(r["FTHG"]), int(r["FTAG"]))
        except (KeyError, ValueError): continue
        res = 0 if hg > ag else (1 if hg == ag else 2)
        if extra:
            S = [f(r.get("PSC" + k)) for k in "HDA"]; O = [(f(r.get("B365C" + k)), "Bet365") for k in "HDA"]
            liga = f"{r['Country']} - {r['League']}"
        else:
            S = [f(r.get("PS" + k)) or f(r.get("PP" + k)) for k in "HDA"]
            O = [max([(f(r.get("B365" + k)) or 0, "Bet365"), (f(r.get("WH" + k)) or 0, "William Hill")]) for k in "HDA"]
            liga = r["Div"]
        if None in S or any(not o[0] for o in O): continue
        inv = [1 / x for x in S]; t = sum(inv)
        for i in range(3):
            o, casa = O[i]
            if o > 10: continue
            (Bx if extra else A).append(dict(d=d, liga=liga, cuota=o, casa=casa, p=inv[i] / t, ok=res == i, v=o * inv[i] / t - 1,
                                             partido=f"{r['Home'] if extra else r['HomeTeam']} - {r['Away'] if extra else r['AwayTeam']}"))
def g(x): return (x["cuota"] - 1) * 100 if x["ok"] else -100
# umbral de las extra elegido con 2012-2019
tr = [x for x in Bx if x["d"] < datetime(2020, 1, 1)]
ent = {}
for u in (0.02, 0.03, 0.05, 0.08, 0.12):
    s = [x for x in tr if x["v"] >= u]; ent[f"{int(u*100)} %"] = dict(apuestas=len(s), roi=round(sum(g(x) for x in s) / len(s), 2) if s else None)
u_extra = 0.03   # Bet365 solo aparece en las ligas extra desde 2025: se aplica la misma regla del 3 % de las principales
selA = [x | {"fuente": "22 ligas principales (Bet365/William Hill)"} for x in A if x["d"] >= INI and x["v"] >= 0.03]
selB = [x | {"fuente": "16 ligas extra (Bet365 cierre)"} for x in Bx if x["d"] >= INI and x["v"] >= u_extra]
def resumen(sel):
    n = len(sel); b = sum(g(x) for x in sel)
    mm = defaultdict(float); aa = defaultdict(float)
    for x in sel: mm[x["d"].strftime("%Y-%m")] += g(x); aa[x["d"].strftime("%Y")] += g(x)
    pos = [v for v in mm.values() if v > 0]; neg = [v for v in mm.values() if v < 0]
    return dict(apuestas=n, acierto=round(100 * sum(x["ok"] for x in sel) / n, 1) if n else None, cuotaMedia=round(sum(x["cuota"] for x in sel) / n, 2) if n else None,
                beneficio=round(b), roi=round(b / n, 2) if n else None, mesesPositivos=len(pos), mesesNegativos=len(neg),
                mediaMesBueno=round(sum(pos) / len(pos)) if pos else 0, mediaMesMalo=round(sum(neg) / len(neg)) if neg else 0,
                porAnio={k: round(v) for k, v in sorted(aa.items())}, meses={k: round(v) for k, v in sorted(mm.items())})
todo = sorted(selA + selB, key=lambda x: x["d"])
por_liga = defaultdict(list)
for x in todo: por_liga[x["liga"]].append(x)
ligas = {k: {a: b for a, b in resumen(v).items() if a not in ("meses",)} for k, v in por_liga.items()}
por_casa = {c: {a: b for a, b in resumen([x for x in todo if x["casa"] == c]).items() if a != "meses"} for c in ("Bet365", "William Hill")}
# ---- banca ----
def banca(regla, pct=None, inicial=5000.0):
    B = inicial; pico = B; caida = 0.0; mm = defaultdict(float); aa = {}
    for x in todo:
        if regla == "fija": s = 100
        elif regla == "pct": s = B * pct
        else: s = B * min(0.03, max(0, 0.25 * x["v"] / (x["cuota"] - 1)))
        s = min(s, B)
        gan = s * (x["cuota"] - 1) if x["ok"] else -s
        B += gan; mm[x["d"].strftime("%Y-%m")] += gan; aa[x["d"].strftime("%Y")] = round(B)
        pico = max(pico, B); caida = max(caida, (pico - B) / pico)
    return dict(bancaFinal=round(B), beneficio=round(B - inicial), peorCaidaPct=round(100 * caida, 1), bancaAFinalDeAnio=aa,
                mesesPositivos=sum(1 for v in mm.values() if v > 0), mesesNegativos=sum(1 for v in mm.values() if v < 0))
bank = {"100 € fijos": banca("fija"), "1 % de la banca": banca("pct", 0.01), "2 % de la banca": banca("pct", 0.02),
        "3 % de la banca": banca("pct", 0.03), "Kelly 1/4 (tope 3 %)": banca("kelly")}
out = dict(desde=INI.strftime("%Y-%m"), umbralExtras=f"{int(u_extra*100)} %", entrenoExtras=ent,
           principales=resumen(selA), extras=resumen(selB), total=resumen(todo), porCasa=por_casa,
           ligas=dict(sorted(ligas.items(), key=lambda kv: -kv[1]["beneficio"])), banca=bank,
           ultimas=[dict(fecha=x["d"].strftime("%Y-%m-%d"), liga=x["liga"], partido=x["partido"], cuota=x["cuota"], casa=x["casa"], ventaja=round(100 * x["v"], 1), gana=x["ok"]) for x in todo[-15:]])
json.dump(out, open(OUT, "w"), ensure_ascii=False, indent=1)
for k in ("principales", "extras", "total"):
    v = out[k]; print(f"== {k}: {v['apuestas']} ap · acierto {v['acierto']}% · cuota {v['cuotaMedia']} · {v['beneficio']:+d} € · ROI {v['roi']} · meses +{v['mesesPositivos']}/-{v['mesesNegativos']} · bueno {v['mediaMesBueno']} malo {v['mediaMesMalo']}")
    print("    ", v["porAnio"])
print("umbral extras", out["umbralExtras"], ent)
print("casas", por_casa)
for k, v in list(out["ligas"].items())[:8] + list(out["ligas"].items())[-5:]: print("  ", k, v["apuestas"], v["beneficio"], v["roi"])
for k, v in bank.items(): print("BANCA", k, v)
