"""Distintas formas de repartir el dinero sobre la MISMA lista de apuestas (valor Bet365 >= 3 % contra Pinnacle,
apertura, 2020-2026, a ciegas) y qué % de días acaba en positivo. Banca inicial 5.000 €.
Uso: python3 -I stakes.py <carpeta_csv> <salida.json>"""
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
B = []
for p in glob.glob(os.path.join(DATA, "*_*.csv")):
    b = os.path.basename(p)
    if b.startswith("new_") or b.split("_")[1][:4] == "1920": continue
    for r in csv.DictReader(open(p, encoding="utf-8-sig", errors="replace")):
        d = fecha(r.get("Date", ""))
        try: hg, ag = int(r["FTHG"]), int(r["FTAG"])
        except (KeyError, ValueError): continue
        if not d: continue
        res = 0 if hg > ag else (1 if hg == ag else 2)
        S = [f(r.get("PS" + k)) or f(r.get("PP" + k)) for k in "HDA"]; O = [f(r.get("B365" + k)) for k in "HDA"]
        if None not in S and None not in O:
            inv = [1 / x for x in S]; t = sum(inv)
            for i in range(3):
                p_ = inv[i] / t
                if O[i] * p_ - 1 >= 0.03 and O[i] <= 10: B.append((d, O[i], p_, res == i))
        so, su, bo, bu = f(r.get("P>2.5")), f(r.get("P<2.5")), f(r.get("B365>2.5")), f(r.get("B365<2.5"))
        if so and su and bo and bu:
            po = (1 / so) / (1 / so + 1 / su); g = hg + ag
            if bo * po - 1 >= 0.03: B.append((d, bo, po, g > 2))
            if bu * (1 - po) - 1 >= 0.03: B.append((d, bu, 1 - po, g < 3))
B.sort(key=lambda x: x[0])
def corre(nombre, stake_fn, filtro=lambda x: True):
    banca = 5000.0; pico = banca; caida = 0.0; dias = defaultdict(float); meses = defaultdict(float); perdidas = 0; n = 0; apostado = 0.0; quiebra = None
    for x in B:
        if not filtro(x): continue
        s = min(stake_fn(x, banca, perdidas), banca)
        if s <= 0:
            if banca < 1 and not quiebra: quiebra = x[0].strftime("%Y-%m")
            continue
        g = s * (x[1] - 1) if x[3] else -s
        banca += g; apostado += s; n += 1; perdidas = 0 if x[3] else perdidas + 1
        dias[x[0].strftime("%Y-%m-%d")] += g; meses[x[0].strftime("%Y-%m")] += g
        pico = max(pico, banca); caida = max(caida, (pico - banca) / pico)
        if banca < 1 and not quiebra: quiebra = x[0].strftime("%Y-%m")
    return dict(regla=nombre, apuestas=n, bancaFinal=round(banca), beneficio=round(banca - 5000), apostado=round(apostado),
                diasPositivos=round(100 * sum(1 for v in dias.values() if v > 0) / len(dias), 1), dias=len(dias),
                mesesPositivos=sum(1 for v in meses.values() if v > 0), meses=len(meses), peorCaidaPct=round(100 * caida, 1), quiebra=quiebra)
R = [
    corre("Fija 100 €", lambda x, b, l: 100),
    corre("1 % de la banca", lambda x, b, l: 0.01 * b),
    corre("Kelly 1/4 (más dinero cuanto más ventaja)", lambda x, b, l: max(0, 0.25 * (x[1] * x[2] - 1) / (x[1] - 1)) * b),
    corre("Según la ventaja (100 € por cada 3 %, tope 400 €)", lambda x, b, l: min(400, 100 * (x[1] * x[2] - 1) / 0.03)),
    corre("Martingala (doblar tras perder, tope 6.400 €)", lambda x, b, l: min(100 * 2 ** l, 6400)),
    corre("Solo cuotas bajas ≤ 2.20, fija 100 €", lambda x, b, l: 100, lambda x: x[1] <= 2.2),
    corre("Solo cuotas bajas ≤ 2.20, martingala", lambda x, b, l: min(100 * 2 ** l, 6400), lambda x: x[1] <= 2.2),
]
json.dump(R, open(OUT, "w"), ensure_ascii=False, indent=1)
for r in R: print(r)
