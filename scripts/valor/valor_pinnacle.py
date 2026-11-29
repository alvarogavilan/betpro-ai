"""Apuesta de valor: Bet365 contra Pinnacle (la casa más afilada), cuotas del MISMO momento.

Para cada partido y mercado (1, X, 2, más/menos 2.5) se calcula la probabilidad real con Pinnacle sin margen.
Se apuestan 100 € en Bet365 si cuota_B365 x prob_real - 1 >= U. Se prueban dos momentos:
  - «apertura»: cuotas de principios de semana (PSH vs B365H, P>2.5 vs B365>2.5)
  - «cierre»: cuotas justo antes del partido (PSCH vs B365CH, PC>2.5 vs B365C>2.5)
Entrenamiento (elegir U): temporadas 2019-20 a 2021-22. Prueba a ciegas: 2022-23 a 2025-26.
Uso: python3 -I valor_pinnacle.py <carpeta_csv> <salida.json>
"""
import csv, glob, json, os, sys
from collections import defaultdict
from datetime import datetime

DATA, OUT = sys.argv[1], sys.argv[2]
UMBRALES = [0.0, 0.01, 0.02, 0.03, 0.05, 0.08]
TRAIN = {"1920", "2021", "2122"}; TEST = {"2223", "2324", "2425", "2526"}

def f(x):
    try:
        v = float(x); return v if v > 1 else None
    except (TypeError, ValueError):
        return None

def fecha(s):
    for fmt in ("%d/%m/%Y", "%d/%m/%y"):
        try: return datetime.strptime(s, fmt)
        except ValueError: pass

pool = {"apertura": [], "cierre": []}
for path in glob.glob(os.path.join(DATA, "*_*.csv")):
    base = os.path.basename(path)
    if base.startswith("new_"): continue
    season = base.split("_")[1][:4]
    if season not in TRAIN | TEST: continue
    for r in csv.DictReader(open(path, encoding="utf-8-sig", errors="replace")):
        d = fecha(r.get("Date", ""))
        try: hg, ag = int(r["FTHG"]), int(r["FTAG"])
        except (KeyError, ValueError): continue
        if not d: continue
        res = 0 if hg > ag else (1 if hg == ag else 2); g = hg + ag
        part = f"{r['HomeTeam']} - {r['AwayTeam']}"
        for mom, sh, so, sho, shu, soo, sou in (("apertura", ("PSH", "PSD", "PSA"), ("B365H", "B365D", "B365A"), "P>2.5", "P<2.5", "B365>2.5", "B365<2.5"),
                                                ("cierre", ("PSCH", "PSCD", "PSCA"), ("B365CH", "B365CD", "B365CA"), "PC>2.5", "PC<2.5", "B365C>2.5", "B365C<2.5")):
            P = [f(r.get(k)) for k in sh]; B = [f(r.get(k)) for k in so]
            if None not in P and None not in B:
                inv = [1 / x for x in P]; s = sum(inv)
                for i, name in enumerate(("1", "X", "2")):
                    pool[mom].append((d, season, r["Div"], part, name, B[i], inv[i] / s, res == i))
            po, pu, bo, bu = f(r.get(sho)), f(r.get(shu)), f(r.get(soo)), f(r.get(sou))
            if po and pu and bo and bu:
                pr = (1 / po) / (1 / po + 1 / pu)
                pool[mom].append((d, season, r["Div"], part, "Más de 2.5", bo, pr, g > 2))
                pool[mom].append((d, season, r["Div"], part, "Menos de 2.5", bu, 1 - pr, g < 3))

def stats(sel):
    n = len(sel); w = sum(b[7] for b in sel); pr = sum((b[5] - 1) * 100 if b[7] else -100 for b in sel)
    return dict(apuestas=n, aciertos=w, acierto=round(100 * w / n, 1) if n else None, beneficio=round(pr), roi=round(pr / (100 * n) * 100, 2) if n else None,
                cuotaMedia=round(sum(b[5] for b in sel) / n, 2) if n else None)

def choose(p, u): return [b for b in p if b[5] * b[6] - 1 >= u and b[5] <= 10]

out = {}
for mom, p in pool.items():
    tr = [b for b in p if b[1] in TRAIN]; te = [b for b in p if b[1] in TEST]
    trs = {u: stats(choose(tr, u)) for u in UMBRALES}
    eleg = [u for u in UMBRALES if trs[u]["apuestas"] >= 300] or UMBRALES[:1]
    u = max(eleg, key=lambda x: trs[x]["roi"])
    sel = sorted(choose(te, u), key=lambda b: b[0])
    meses, dias, mk = defaultdict(lambda: [0, 0, 0.0]), defaultdict(lambda: [0, 0.0]), defaultdict(lambda: [0, 0, 0.0])
    banca, curva, pico, caida = 0.0, [], 0.0, 0.0
    for b in sel:
        g = (b[5] - 1) * 100 if b[7] else -100
        m = meses[b[0].strftime("%Y-%m")]; m[0] += 1; m[1] += b[7]; m[2] += g
        dd = dias[b[0].strftime("%Y-%m-%d")]; dd[0] += 1; dd[1] += g
        k = mk[b[4]]; k[0] += 1; k[1] += b[7]; k[2] += g
        banca += g; pico = max(pico, banca); caida = max(caida, pico - banca)
    out[mom] = dict(partidosEntreno=len({(b[0], b[3]) for b in tr}), partidosPrueba=len({(b[0], b[3]) for b in te}),
                    umbralesEntreno={f"{int(x*100)}%": v for x, v in trs.items()}, umbralElegido=f"{int(u*100)}%",
                    prueba=stats(sel), pruebaTodos={f"{int(x*100)}%": stats(choose(te, x)) for x in UMBRALES},
                    porMercado={k: dict(apuestas=v[0], acierto=round(100 * v[1] / v[0], 1), beneficio=round(v[2])) for k, v in mk.items()},
                    meses={k: dict(apuestas=v[0], acierto=round(100 * v[1] / v[0], 1), beneficio=round(v[2])) for k, v in sorted(meses.items())},
                    dias={k: dict(apuestas=v[0], beneficio=round(v[1])) for k, v in sorted(dias.items())},
                    mesesPositivos=sum(1 for v in meses.values() if v[2] > 0), mesesTotales=len(meses), peorCaida=round(caida),
                    diasPositivos=sum(1 for v in dias.values() if v[1] > 0), diasTotales=len(dias))
json.dump(out, open(OUT, "w"), ensure_ascii=False, indent=1)
for mom, v in out.items():
    print(f"== {mom}: entreno {v['partidosEntreno']} partidos, prueba {v['partidosPrueba']} · umbral elegido {v['umbralElegido']}")
    print("   entreno:", {k: (x['apuestas'], x['roi']) for k, x in v["umbralesEntreno"].items()})
    print("   PRUEBA:", v["prueba"], f"| meses + {v['mesesPositivos']}/{v['mesesTotales']} | días + {v['diasPositivos']}/{v['diasTotales']} | peor caída {v['peorCaida']} €")
    print("   prueba todos:", {k: (x['apuestas'], x['roi']) for k, x in v["pruebaTodos"].items()})
    print("   por mercado:", v["porMercado"])
