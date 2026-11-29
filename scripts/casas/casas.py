"""Valor contra Pinnacle usando VARIAS casas: en cada partido se coge la mejor cuota entre las casas del usuario.

Casas en el histórico (football-data.co.uk): Bet365 (todas las temporadas), William Hill (1X2 hasta 2024-25),
bwin (1X2, todas), Betfair Exchange (desde 2024-25; se descuenta un 5 % de comisión sobre lo ganado).
Casino Barcelona no aparece en ningún histórico público.
Precio justo: Pinnacle sin margen (apertura). Cada temporada el umbral se elige solo con las anteriores.
Uso: python3 -I casas.py <carpeta_csv> <salida.json>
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
def bfe(o): return 1 + (o - 1) * 0.95 if o else None
VARS = {"Solo Bet365": ("B365",), "Bet365 + William Hill + Betfair": ("B365", "WH", "BFE"),
        "Bet365 + William Hill + Betfair + bwin": ("B365", "WH", "BFE", "BW")}
P = []   # (fecha, temporada, variante, mercado, cuota, casa, prob, ok)
for path in glob.glob(os.path.join(DATA, "*_*.csv")):
    b = os.path.basename(path)
    if b.startswith("new_"): continue
    season = b.split("_")[1][:4]
    for r in csv.DictReader(open(path, encoding="utf-8-sig", errors="replace")):
        d = fecha(r.get("Date", ""))
        try: hg, ag = int(r["FTHG"]), int(r["FTAG"])
        except (KeyError, ValueError): continue
        if not d: continue
        res = 0 if hg > ag else (1 if hg == ag else 2); g = hg + ag
        S = [f(r.get("PS" + k)) or f(r.get("PP" + k)) for k in "HDA"]
        so, su = f(r.get("P>2.5")), f(r.get("P<2.5"))
        for var, casas in VARS.items():
            if None not in S:
                inv = [1 / x for x in S]; t = sum(inv)
                for i, k in enumerate("HDA"):
                    ofertas = [(bfe(f(r.get(c + k))) if c == "BFE" else f(r.get(c + k)), c) for c in casas]
                    ofertas = [o for o in ofertas if o[0]]
                    if not ofertas: continue
                    o, c = max(ofertas)
                    P.append((d, season, var, "1X2", o, c, inv[i] / t, res == i))
            if so and su:
                po = (1 / so) / (1 / so + 1 / su)
                for lado, pk, ok in ((">2.5", po, g > 2), ("<2.5", 1 - po, g < 3)):
                    ofertas = [(bfe(f(r.get(c + lado))) if c == "BFE" else f(r.get(c + lado)), c) for c in casas if c in ("B365", "BFE")]
                    ofertas = [o for o in ofertas if o[0]]
                    if not ofertas: continue
                    o, c = max(ofertas)
                    P.append((d, season, var, "más/menos 2.5", o, c, pk, ok))
P.sort(key=lambda x: x[0])
TEMPS = ["1920", "2021", "2122", "2223", "2324", "2425", "2526", "2627"]
UMB = [0.02, 0.03, 0.04, 0.05, 0.08]
def g_(x): return (x[4] - 1) * 100 if x[7] else -100
def elige(sel, u): return [x for x in sel if x[4] * x[6] - 1 >= u and x[4] <= 10]
out = {}
for var in VARS:
    for mk in ("1X2", "1X2 + más/menos 2.5"):
        pv = [x for x in P if x[2] == var and (mk != "1X2" or x[3] == "1X2")]
        todas = []; um = {}
        for i, t in enumerate(TEMPS[1:], 1):
            pasado = [x for x in pv if x[1] in TEMPS[:i]]
            rs = {u: elige(pasado, u) for u in UMB}
            ok = [u for u in UMB if len(rs[u]) >= 300] or UMB[:1]
            u = max(ok, key=lambda u: sum(g_(x) for x in rs[u]) / max(1, len(rs[u])))
            um[t] = f"{int(u*100)} %"; todas += elige([x for x in pv if x[1] == t], u)
        mm = defaultdict(float); casa = defaultdict(lambda: [0, 0.0]); anio = defaultdict(float)
        for x in todas: mm[x[0].strftime("%Y-%m")] += g_(x); casa[x[5]][0] += 1; casa[x[5]][1] += g_(x); anio[x[0].strftime("%Y")] += g_(x)
        pos = [v for v in mm.values() if v > 0]; neg = [v for v in mm.values() if v < 0]
        acc = pico = caida = 0
        for k in sorted(mm): acc += mm[k]; pico = max(pico, acc); caida = max(caida, pico - acc)
        n = len(todas); b = sum(g_(x) for x in todas)
        out[f"{var} · {mk}"] = dict(umbrales=um, apuestas=n, beneficio=round(b), roi=round(b / n, 2), mesesPositivos=len(pos), mesesNegativos=len(neg),
                                    mediaMesBueno=round(sum(pos) / len(pos)) if pos else 0, mediaMesMalo=round(sum(neg) / len(neg)) if neg else 0,
                                    peorCaida=round(caida), porAnio={k: round(v) for k, v in sorted(anio.items())},
                                    porCasa={k: dict(apuestas=v[0], beneficio=round(v[1])) for k, v in casa.items()},
                                    meses={k: round(v) for k, v in sorted(mm.items())})
json.dump(out, open(OUT, "w"), ensure_ascii=False, indent=1)
for k, v in out.items():
    print(f"== {k}: {v['apuestas']} ap · {v['beneficio']:+d} € · ROI {v['roi']} · meses +{v['mesesPositivos']}/-{v['mesesNegativos']} · bueno {v['mediaMesBueno']} malo {v['mediaMesMalo']} · caída {v['peorCaida']}")
    print("    años", v["porAnio"], "| casas", v["porCasa"], "| umbrales", v["umbrales"])
