"""Años de apuestas ficticias (100 € cada una) mes a mes: ¿existe algo que gane TODOS los meses?

Datos: football-data.co.uk, 22 ligas, julio 2019 - noviembre 2026, cuotas reales (Bet365, Pinnacle, máximo del mercado).
A) Valor contra Pinnacle con re-selección anual a ciegas (walk-forward): cada 1 de julio se elige el umbral con
   TODO lo anterior y se aplica a la temporada siguiente sin tocarlo. Variantes: Bet365 apertura, Bet365 cierre y
   «mejor cuota del mercado» (requiere varias casas).
B) Búsqueda masiva: miles de combinaciones (mercado x liga x franja de cuota x franja de ventaja). Se buscan las que
   ganaron TODOS o casi todos los meses de 2019-2022 y se miran mes a mes en 2022-2026, a ciegas.
Uso: python3 -I mensual.py <carpeta_csv> <salida.json>
"""
import csv, glob, json, os, sys
from collections import defaultdict
from datetime import datetime
from itertools import product

DATA, OUT = sys.argv[1:3]
def f(x):
    try: v = float(x); return v if v > 1 else None
    except (TypeError, ValueError): return None
def fecha(s):
    for fmt in ("%d/%m/%Y", "%d/%m/%y"):
        try: return datetime.strptime(s, fmt)
        except ValueError: pass

# Cada apuesta posible: (fecha, temporada, liga, mercado, variante, cuota, prob_pinnacle, ok)
P = []
VAR = {"Bet365 apertura": ("B365", "PS", ""), "Bet365 cierre": ("B365C", "PSC", "C"), "Mejor cuota apertura": ("Max", "PS", "")}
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
        for var, (bk, sh, c) in VAR.items():
            S = [f(r.get(sh + k)) or f(r.get(sh.replace("PS", "PP") + k)) for k in "HDA"]
            B = [f(r.get(bk + k)) for k in "HDA"]
            if None not in S and None not in B:
                inv = [1 / x for x in S]; s = sum(inv)
                for i, m in enumerate(("1", "X", "2")): P.append((d, season, r["Div"], m, var, B[i], inv[i] / s, res == i))
            so, su = f(r.get(f"P{c}>2.5")), f(r.get(f"P{c}<2.5")); bo, bu = f(r.get(f"{bk}>2.5")), f(r.get(f"{bk}<2.5"))
            if so and su and bo and bu:
                po = (1 / so) / (1 / so + 1 / su)
                P.append((d, season, r["Div"], "Más 2.5", var, bo, po, g > 2)); P.append((d, season, r["Div"], "Menos 2.5", var, bu, 1 - po, g < 3))
P.sort(key=lambda x: x[0])
mes = lambda d: d.strftime("%Y-%m")
def g_(x): return (x[5] - 1) * 100 if x[7] else -100
def mensual(sel):
    m = defaultdict(lambda: [0, 0.0])
    for x in sel: v = m[mes(x[0])]; v[0] += 1; v[1] += g_(x)
    return {k: dict(apuestas=v[0], beneficio=round(v[1])) for k, v in sorted(m.items())}
def resumen(sel, meses_todos=None):
    mm = mensual(sel); n = len(sel); b = sum(g_(x) for x in sel)
    banca = pico = caida = 0.0
    for k in mm: banca += mm[k]["beneficio"]; pico = max(pico, banca); caida = max(caida, pico - banca)
    pos = sum(1 for v in mm.values() if v["beneficio"] > 0)
    return dict(apuestas=n, beneficio=round(b), roi=round(b / n, 2) if n else None, mesesConApuestas=len(mm), mesesPositivos=pos,
                mesesNegativos=sum(1 for v in mm.values() if v["beneficio"] < 0), peorMes=min((v["beneficio"] for v in mm.values()), default=0),
                mejorMes=max((v["beneficio"] for v in mm.values()), default=0), peorCaida=round(caida), meses=mm)

# ---------- A) walk-forward anual ----------
TEMPS = ["1920", "2021", "2122", "2223", "2324", "2425", "2526", "2627"]
UMB = [0.02, 0.03, 0.05, 0.08, 0.12]
def elige(sel, u): return [x for x in sel if x[5] * x[6] - 1 >= u and x[5] <= 10]
A = {}
for var in VAR:
    pv = [x for x in P if x[4] == var]
    todas = []; umbrales = {}
    for i, t in enumerate(TEMPS[1:], 1):
        pasado = [x for x in pv if x[1] in TEMPS[:i]]
        if not pasado: continue
        rs = {u: elige(pasado, u) for u in UMB}
        ok = [u for u in UMB if len(rs[u]) >= 300] or UMB[:1]
        u = max(ok, key=lambda u: sum(g_(x) for x in rs[u]) / max(1, len(rs[u])))
        umbrales[t] = f"{int(u*100)} %"
        todas += elige([x for x in pv if x[1] == t], u)
    A[var] = dict(umbralPorTemporada=umbrales, **resumen(todas))

# ---------- B) búsqueda masiva ----------
def fr_cuota(o):
    for lo, hi in ((1.0, 1.5), (1.5, 2.0), (2.0, 3.0), (3.0, 5.0), (5.0, 10.1)):
        if lo <= o < hi: return f"cuota {lo}-{hi}"
def fr_v(v):
    for lo, hi in ((0.0, 0.02), (0.02, 0.04), (0.04, 0.07), (0.07, 0.12), (0.12, 1.0)):
        if lo <= v < hi: return f"ventaja {int(lo*100)}-{int(hi*100)} %"
grupos = defaultdict(list)
for x in P:
    if x[5] > 10: continue
    v = x[5] * x[6] - 1
    if v < 0: continue
    dims = (x[4], x[2], x[3], fr_cuota(x[5]), fr_v(v))
    for mask in product((0, 1), repeat=4):
        k = (dims[0],) + tuple(d if m else "*" for d, m in zip(dims[1:], mask))
        grupos[k].append(x)
CORTE = datetime(2022, 7, 1)
cands = []
for k, sel in grupos.items():
    tr = [x for x in sel if x[0] < CORTE]; te = [x for x in sel if x[0] >= CORTE]
    if len(tr) < 150 or len(te) < 50: continue
    rt = resumen(tr)
    if rt["mesesConApuestas"] < 15: continue
    frac = rt["mesesPositivos"] / rt["mesesConApuestas"]
    cands.append((frac, rt["roi"], k, rt, tr, te))
cands.sort(key=lambda c: (-c[0], -c[1]))
B = []
for frac, roi, k, rt, tr, te in cands[:25]:
    rp = resumen(te)
    B.append(dict(combinacion=" · ".join(x for x in k if x != "*"), entreno={a: b for a, b in rt.items() if a != "meses"},
                  pctMesesPositivosEntreno=round(100 * frac, 1), prueba={a: b for a, b in rp.items() if a != "meses"},
                  pctMesesPositivosPrueba=round(100 * rp["mesesPositivos"] / rp["mesesConApuestas"], 1), mesesPrueba=rp["meses"]))
mejores_tr = sum(1 for c in cands if c[0] == 1.0)
out = dict(apuestasPosibles=len(P), combinacionesProbadas=len(grupos), combinacionesConMuestra=len(cands), combinacionesTodosMesesPositivosEnEntreno=mejores_tr,
           walkForward=A, busqueda=B)
json.dump(out, open(OUT, "w"), ensure_ascii=False, indent=1)
print(f"apuestas posibles {len(P):,} · combinaciones {len(grupos):,} · con muestra {len(cands):,} · 100 % meses + en entreno: {mejores_tr}")
for var, v in A.items():
    print(f"== {var}: {v['umbralPorTemporada']} · {v['apuestas']} ap · {v['beneficio']:+d} € · ROI {v['roi']} · meses + {v['mesesPositivos']} / - {v['mesesNegativos']} de {v['mesesConApuestas']} · peor mes {v['peorMes']} · mejor {v['mejorMes']} · peor caída {v['peorCaida']}")
    print("   ", " ".join(f"{k[2:]}:{m['beneficio']:+d}" for k, m in v["meses"].items()))
print("== Búsqueda: mejores por % de meses positivos en 2019-2022 -> qué pasó en 2022-2026")
for o in B[:20]:
    print(f"   {o['combinacion']}: entreno {o['pctMesesPositivosEntreno']}% meses + (ROI {o['entreno']['roi']}, {o['entreno']['apuestas']} ap) | PRUEBA {o['pctMesesPositivosPrueba']}% meses + · ROI {o['prueba']['roi']} · {o['prueba']['apuestas']} ap · {o['prueba']['beneficio']:+d} €")
