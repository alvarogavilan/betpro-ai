"""Rotación y consenso entre deportes: cada mes se apuesta a lo que mejor va, a ciegas.

Universo de estrategias (cada una = un deporte + mercado + un rasgo: favorito/no favorito, local/visitante,
franja de probabilidad, movimiento de línea, nivel, superficie, más/menos...): todas las de multideporte.py
(tenis, NBA, NHL, MLB, NFL, props, eSports) + el valor de fútbol contra Pinnacle.
Reglas probadas, decididas SOLO con meses anteriores:
  - «La mejor del último mes», «las 3 mejores de los últimos 3 meses», «las 10 mejores de los últimos 6 meses».
  - «Consenso»: solo las estrategias en positivo en cada uno de los últimos 3 meses.
  - «Cartera»: todas las que ganaban en su periodo de entrenamiento, a la vez.
Uso: python3 -I rotacion.py <carpeta_hf> <carpeta_fd> <salida.json>
"""
import json, os, runpy, sys
from collections import defaultdict
HF, FD, OUT = sys.argv[1:4]
aqui = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv; sys.argv = ["multideporte.py", HF, "/tmp/_multi_tmp.json"]
import io, contextlib
with contextlib.redirect_stdout(io.StringIO()):
    ns = runpy.run_path(os.path.join(aqui, "..", "multideporte", "multideporte.py"))
    sys.argv = ["mensual.py", FD, "/tmp/_anios_tmp.json"]
    na = runpy.run_path(os.path.join(aqui, "..", "anios", "mensual.py"))
sys.argv = argv
# serie mensual por estrategia
serie = defaultdict(lambda: defaultdict(lambda: [0, 0.0]))
for x in ns["apuestas"]:
    if x["dep"] == "Caballos": continue
    m = x["fecha"][:7]
    for c, v in x["g"].items():
        k = f'{x["dep"]} · {x["mercado"]} · {c}={v}'
        s = serie[k][m]; s[0] += 1; s[1] += x["benef"]
    s = serie[f'{x["dep"]} · {x["mercado"]} · todo'][m]; s[0] += 1; s[1] += x["benef"]
for m, v in na["A"]["Bet365 apertura"]["meses"].items():
    serie["Fútbol · valor contra Pinnacle (Bet365 ≥3 %)"][m] = [v["apuestas"], float(v["beneficio"])]
meses = sorted({m for s in serie.values() for m in s})
meses = [m for m in meses if m >= "2024-10"]   # periodo en que hay varios deportes a la vez
def roi(k, ms):
    n = sum(serie[k][m][0] for m in ms if m in serie[k]); b = sum(serie[k][m][1] for m in ms if m in serie[k])
    return (b / n if n >= 20 else None), n
reglas = {}
def corre(nombre, elegir):
    res = {}
    for i, m in enumerate(meses):
        prev = meses[max(0, i - 6):i]
        if len(prev) < 3: continue
        sel = elegir(prev)
        n = sum(serie[k][m][0] for k in sel if m in serie[k]); b = sum(serie[k][m][1] for k in sel if m in serie[k])
        if n: res[m] = dict(apuestas=n, beneficio=round(b), estrategias=sel[:5])
    tot = sum(v["beneficio"] for v in res.values()); n = sum(v["apuestas"] for v in res.values())
    reglas[nombre] = dict(meses=res, beneficio=round(tot), apuestas=n, roi=round(tot / n, 2) if n else None,
                          mesesPositivos=sum(1 for v in res.values() if v["beneficio"] > 0), mesesTotales=len(res))
def top(k_, ventana):
    def f(prev):
        ms = prev[-ventana:]
        c = [(roi(k, ms)[0], k) for k in serie]
        c = [x for x in c if x[0] is not None]
        return [k for _, k in sorted(c, reverse=True)[:k_]]
    return f
corre("La mejor del último mes", top(1, 1))
corre("Las 3 mejores de los últimos 3 meses", top(3, 3))
corre("Las 10 mejores de los últimos 6 meses", top(10, 6))
def consenso(prev):
    out = []
    for k in serie:
        ult = prev[-3:]
        if all(m in serie[k] and serie[k][m][0] >= 5 and serie[k][m][1] > 0 for m in ult): out.append(k)
    return out
corre("Consenso: en positivo los 3 últimos meses", consenso)
def todas_positivas_6(prev):
    return [k for k in serie if (roi(k, prev)[0] or -1) > 0.03]
corre("Cartera: todo lo que gana >3 % en los últimos 6 meses", todas_positivas_6)
json.dump(dict(meses=meses, estrategias=len(serie), reglas=reglas), open(OUT, "w"), ensure_ascii=False, indent=1)
print(f"estrategias {len(serie)} · meses {meses[0]}..{meses[-1]}")
for n, r in reglas.items():
    print(f"== {n}: {r['apuestas']} ap · {r['beneficio']:+d} € · ROI {r['roi']} · meses + {r['mesesPositivos']}/{r['mesesTotales']}")
    print("    ", " ".join(f"{m[2:]}:{v['beneficio']:+d}" for m, v in r["meses"].items()))
