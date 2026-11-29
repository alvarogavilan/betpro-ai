"""Apuesta de valor contra el mercado afilado (Pinnacle / Betfair Exchange), con cuotas reales de Bet365.

Idea: Pinnacle y Betfair Exchange son los precios más precisos. Su probabilidad sin margen es la
«probabilidad real». Se apuesta 100 € en Bet365 solo cuando Bet365 paga más que esa probabilidad
real en al menos un umbral U: cuota_B365 x prob_real - 1 >= U.

Datos (football-data.co.uk):
  - 16 ligas «extra» 2012-2026 con cuotas de CIERRE de Pinnacle (PSC*), Exchange (BFEC*) y Bet365 (B365C*), 1X2.
  - 22 ligas principales 2024-2027 con cuotas de Exchange (BFE*) y Bet365 (B365*), 1X2 y más/menos 2.5.
Validación: el umbral se elige SOLO con el periodo de entrenamiento y se aplica a ciegas en el de prueba.
Uso: python3 -I valor_futbol.py <carpeta_csv> <salida.json>
"""
import csv, glob, json, os, sys
from collections import defaultdict
from datetime import datetime

DATA, OUT = sys.argv[1], sys.argv[2]
UMBRALES = [0.0, 0.02, 0.04, 0.06, 0.08, 0.10, 0.15]

def f(x):
    try:
        v = float(x); return v if v > 1 else None
    except (TypeError, ValueError):
        return None

def fecha(s):
    for fmt in ("%d/%m/%Y", "%d/%m/%y"):
        try: return datetime.strptime(s, fmt)
        except ValueError: pass
    return None

bets_pool = []  # (fecha, origen, liga, partido, mercado, cuota_b365, prob_real, gana)

# --- Ligas extra: cierre Pinnacle vs cierre Bet365 (1X2) ---
for path in glob.glob(os.path.join(DATA, "new_*.csv")):
    for r in csv.DictReader(open(path, encoding="utf-8-sig", errors="replace")):
        d = fecha(r.get("Date", ""))
        try: hg, ag = int(r["HG"]), int(r["AG"])
        except (KeyError, ValueError): continue
        sharp = [f(r.get(k)) for k in ("PSCH", "PSCD", "PSCA")]
        soft = [f(r.get(k)) for k in ("B365CH", "B365CD", "B365CA")]
        if not d or None in sharp or None in soft: continue
        inv = [1 / x for x in sharp]; s = sum(inv); p = [x / s for x in inv]
        res = 0 if hg > ag else (1 if hg == ag else 2)
        for i, name in enumerate(("1", "X", "2")):
            bets_pool.append((d, "extra", f"{r['Country']} - {r['League']}", f"{r['Home']} - {r['Away']}", name, soft[i], p[i], res == i))

# --- Ligas principales: Exchange vs Bet365 (1X2 y más/menos 2.5), cuotas prepartido ---
for path in glob.glob(os.path.join(DATA, "*_2[456]2[567].csv")):
    for r in csv.DictReader(open(path, encoding="utf-8-sig", errors="replace")):
        d = fecha(r.get("Date", ""))
        try: hg, ag = int(r["FTHG"]), int(r["FTAG"])
        except (KeyError, ValueError): continue
        if not d: continue
        res = 0 if hg > ag else (1 if hg == ag else 2)
        ex = [f(r.get(k)) for k in ("BFEH", "BFED", "BFEA")]; bk = [f(r.get(k)) for k in ("B365H", "B365D", "B365A")]
        if None not in ex and None not in bk:
            inv = [1 / x for x in ex]; s = sum(inv); p = [x / s for x in inv]
            for i, name in enumerate(("1", "X", "2")):
                bets_pool.append((d, "principal", r["Div"], f"{r['HomeTeam']} - {r['AwayTeam']}", name, bk[i], p[i], res == i))
        exo, exu, bo, bu = f(r.get("BFE>2.5")), f(r.get("BFE<2.5")), f(r.get("B365>2.5")), f(r.get("B365<2.5"))
        if exo and exu and bo and bu:
            po = (1 / exo) / (1 / exo + 1 / exu); g = hg + ag
            bets_pool.append((d, "principal", r["Div"], f"{r['HomeTeam']} - {r['AwayTeam']}", "Más de 2.5", bo, po, g > 2))
            bets_pool.append((d, "principal", r["Div"], f"{r['HomeTeam']} - {r['AwayTeam']}", "Menos de 2.5", bu, 1 - po, g < 3))

def run(pool, u):
    sel = [b for b in pool if b[5] * b[6] - 1 >= u and b[5] <= 15]
    n = len(sel); w = sum(b[7] for b in sel)
    prof = sum((b[5] - 1) * 100 if b[7] else -100 for b in sel)
    return sel, dict(apuestas=n, aciertos=w, acierto=round(100 * w / n, 1) if n else None, beneficio=round(prof), roi=round(prof / (100 * n) * 100, 2) if n else None,
                     cuotaMedia=round(sum(b[5] for b in sel) / n, 2) if n else None)

out = {}
for origen, corte_train, inicio_test in (("extra", datetime(2020, 12, 31), datetime(2021, 1, 1)), ("principal", datetime(2025, 6, 30), datetime(2025, 7, 1))):
    pool = [b for b in bets_pool if b[1] == origen]
    train = [b for b in pool if b[0] <= corte_train]; test = [b for b in pool if b[0] >= inicio_test]
    tr = {u: run(train, u)[1] for u in UMBRALES}
    # Umbral elegido en entrenamiento: el de mayor ROI con al menos 500 apuestas
    elegible = [u for u in UMBRALES if tr[u]["apuestas"] >= 500] or UMBRALES[:1]
    print(origen, "pool", len(pool), "train", len(train), "test", len(test), {u: tr[u]["apuestas"] for u in UMBRALES})
    u_best = max(elegible, key=lambda u: tr[u]["roi"])
    sel, te = run(test, u_best)
    dias = defaultdict(lambda: [0, 0, 0.0]); meses = defaultdict(lambda: [0, 0, 0.0])
    for b in sel:
        for agg, k in ((dias, b[0].strftime("%Y-%m-%d")), (meses, b[0].strftime("%Y-%m"))):
            x = agg[k]; x[0] += 1; x[1] += b[7]; x[2] += (b[5] - 1) * 100 if b[7] else -100
    by_market = defaultdict(lambda: [0, 0, 0.0])
    for b in sel:
        x = by_market[b[4]]; x[0] += 1; x[1] += b[7]; x[2] += (b[5] - 1) * 100 if b[7] else -100
    out[origen] = dict(
        entrenamiento=f"hasta {corte_train.date()}", prueba=f"desde {inicio_test.date()}",
        umbralesEntreno={f"{int(u*100)}%": v for u, v in tr.items()}, umbralElegido=f"{int(u_best*100)}%",
        prueba_resultado=te, pruebaTodosUmbrales={f"{int(u*100)}%": run(test, u)[1] for u in UMBRALES},
        porMercado={k: dict(apuestas=v[0], acierto=round(100 * v[1] / v[0], 1), beneficio=round(v[2])) for k, v in by_market.items()},
        meses={k: dict(apuestas=v[0], acierto=round(100 * v[1] / v[0], 1), beneficio=round(v[2])) for k, v in sorted(meses.items())},
        dias={k: dict(apuestas=v[0], beneficio=round(v[2])) for k, v in sorted(dias.items())},
        mesesPositivos=sum(1 for v in meses.values() if v[2] > 0), mesesTotales=len(meses),
        ejemplos=[dict(fecha=b[0].strftime("%Y-%m-%d"), liga=b[2], partido=b[3], mercado=b[4], cuotaB365=b[5], probReal=round(b[6], 3), gana=b[7]) for b in sel[-15:]])
json.dump(out, open(OUT, "w"), ensure_ascii=False, indent=1)
for o, v in out.items():
    print(f"== {o}: umbral elegido en entreno {v['umbralElegido']} | entreno: {v['umbralesEntreno'][v['umbralElegido']]}")
    print("   PRUEBA a ciegas:", v["prueba_resultado"], f"| meses en positivo {v['mesesPositivos']}/{v['mesesTotales']}")
    print("   todos los umbrales en prueba:", {k: (x["apuestas"], x["roi"]) for k, x in v["pruebaTodosUmbrales"].items()})
    print("   por mercado:", v["porMercado"])
