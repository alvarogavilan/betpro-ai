"""«Casi nunca falla»: millones de apuestas ficticias de 100 € en fútbol (22 ligas, 2019-2026).

Para cada partido se prueban ~20 mercados (goles, 1ª/2ª parte, córners, tarjetas, favorito) en
todos los grupos posibles: liga x goles esperados x fuerza del favorito (y sus combinaciones).
Entrenamiento: temporadas 2019-20 a 2023-24 -> se eligen los grupos que aciertan >= 93 %.
Prueba a ciegas: 2024-25 a 2026-27 -> se mide si siguen sin fallar, mes a mes.
Cuotas: 1X2 y doble oportunidad son reales (Bet365). Goles: cuota estimada desde la cuota real de
más/menos 2.5 de Bet365 (Poisson, con un 5 % de margen de casa). Córners/tarjetas: sin cuotas -> se da la
cuota mínima para no perder (1/acierto).
Uso: python3 -I casi_nunca.py <carpeta_csv> <salida.json>
"""
import csv, glob, json, math, os, sys
from collections import defaultdict
from datetime import datetime

DATA, OUT = sys.argv[1], sys.argv[2]
TRAIN = {"1920", "2021", "2122", "2223", "2324"}; TEST = {"2425", "2526", "2627"}
MARGEN = 1.05

def f(x):
    try:
        v = float(x); return v if v > 1 else None
    except (TypeError, ValueError): return None
def i(x):
    try: return int(x)
    except (TypeError, ValueError): return None
def fecha(s):
    for fmt in ("%d/%m/%Y", "%d/%m/%y"):
        try: return datetime.strptime(s, fmt)
        except ValueError: pass
def pcum(l, k):  # P(X <= k)
    return sum(math.exp(-l) * l ** j / math.factorial(j) for j in range(k + 1))
def lam_de_over25(p):
    lo, hi = 0.1, 8.0
    for _ in range(40):
        m = (lo + hi) / 2
        if 1 - pcum(m, 2) < p: lo = m
        else: hi = m
    return (lo + hi) / 2

def banda(x, cortes, nombres):
    for c, n in zip(cortes, nombres):
        if x < c: return n
    return nombres[-1]

stats = defaultdict(lambda: [0, 0, 0.0])          # train: n, aciertos, suma de cuotas
test = defaultdict(lambda: defaultdict(lambda: [0, 0, 0.0]))
total_apuestas = 0; partidos = 0
for path in glob.glob(os.path.join(DATA, "*_*.csv")):
    b = os.path.basename(path)
    if b.startswith("new_"): continue
    season = b.split("_")[1][:4]
    if season not in TRAIN | TEST: continue
    for r in csv.DictReader(open(path, encoding="utf-8-sig", errors="replace")):
        d = fecha(r.get("Date", "")); hg, ag, hh, ha = i(r.get("FTHG")), i(r.get("FTAG")), i(r.get("HTHG")), i(r.get("HTAG"))
        H, D, A, O, U = (f(r.get(k)) for k in ("B365H", "B365D", "B365A", "B365>2.5", "B365<2.5"))
        if not d or None in (hg, ag, hh, ha) or None in (H, D, A, O, U): continue
        partidos += 1
        po = (1 / O) / (1 / O + 1 / U); lam = lam_de_over25(po)
        s = 1 / H + 1 / D + 1 / A; pfav = max(1 / H, 1 / A) / s
        fav = "H" if H <= A else "A"
        g, g1, g2 = hg + ag, hh + ha, hg + ag - hh - ha
        mf = (hg - ag) if fav == "H" else (ag - hg)
        gf = hg if fav == "H" else ag
        def est(p): return max(1.01, round(1 / (p * MARGEN), 2))
        l1, l2 = lam * 0.45, lam * 0.55
        mk = [
            ("Más de 0.5 goles", g > 0, est(1 - pcum(lam, 0))),
            ("Más de 1.5 goles", g > 1, est(1 - pcum(lam, 1))),
            ("Menos de 3.5 goles", g < 4, est(pcum(lam, 3))),
            ("Menos de 4.5 goles", g < 5, est(pcum(lam, 4))),
            ("Menos de 5.5 goles", g < 6, est(pcum(lam, 5))),
            ("Gol en la 1ª parte (más de 0.5)", g1 > 0, est(1 - pcum(l1, 0))),
            ("Gol en la 2ª parte (más de 0.5)", g2 > 0, est(1 - pcum(l2, 0))),
            ("1ª parte menos de 2.5 goles", g1 < 3, est(pcum(l1, 2))),
            ("2ª parte menos de 3.5 goles", g2 < 4, est(pcum(l2, 3))),
            ("Doble oportunidad del favorito", mf >= 0, round(1 / (1 / (H if fav == "H" else A) + 1 / D), 2)),
            ("Gana el favorito", mf > 0, H if fav == "H" else A),
            ("El favorito marca", gf > 0, None),
        ]
        hc, ac, hy, ay = i(r.get("HC")), i(r.get("AC")), i(r.get("HY")), i(r.get("AY"))
        if hc is not None and ac is not None:
            c = hc + ac
            mk += [("Más de 5.5 córners", c > 5, None), ("Más de 6.5 córners", c > 6, None),
                   ("Menos de 14.5 córners", c < 15, None), ("Menos de 15.5 córners", c < 16, None)]
        if hy is not None and ay is not None:
            y = hy + ay
            mk += [("Menos de 7.5 amarillas", y < 8, None), ("Menos de 8.5 amarillas", y < 9, None)]
        ctx = (r["Div"], banda(lam, (2.2, 2.6, 3.0, 3.4), ("goles esp. <2.2", "goles esp. 2.2-2.6", "goles esp. 2.6-3.0", "goles esp. 3.0-3.4", "goles esp. 3.4+")),
               banda(pfav, (0.45, 0.55, 0.65, 0.75), ("favorito <45 %", "favorito 45-55 %", "favorito 55-65 %", "favorito 65-75 %", "favorito 75 %+")))
        mes = d.strftime("%Y-%m")
        for nombre, ok, cuota in mk:
            for a in (0, 1):
                for bb in (0, 1):
                    for cc in (0, 1):
                        k = (nombre, ctx[0] if a else "*", ctx[1] if bb else "*", ctx[2] if cc else "*")
                        total_apuestas += 1
                        t = stats[k] if season in TRAIN else test[k][mes]
                        t[0] += 1; t[1] += ok; t[2] += cuota or 0

LIGAS = {"E0": "Premier", "E1": "Championship", "E2": "League One", "E3": "League Two", "EC": "National League", "SC0": "Escocia", "SC1": "Escocia 2",
         "SC2": "Escocia 3", "SC3": "Escocia 4", "D1": "Bundesliga", "D2": "2. Bundesliga", "SP1": "LaLiga", "SP2": "LaLiga 2", "I1": "Serie A", "I2": "Serie B",
         "F1": "Ligue 1", "F2": "Ligue 2", "N1": "Eredivisie", "B1": "Bélgica", "P1": "Portugal", "T1": "Turquía", "G1": "Grecia"}
def label(k):
    return " · ".join([k[0]] + [LIGAS.get(x, x) for x in k[1:] if x != "*"])

res = []
for k, (n, w, sc) in stats.items():
    if n < 300 or w / n < 0.93: continue
    tm = test.get(k, {}); tn = sum(v[0] for v in tm.values()); tw = sum(v[1] for v in tm.values()); ts = sum(v[2] for v in tm.values())
    if tn < 100: continue
    con_cuota = ts > 0
    cuota = ts / tn if con_cuota else None
    benef = None
    if con_cuota:  # beneficio con la cuota (real o estimada) de cada apuesta
        benef = 0.0
    meses = {m: dict(apuestas=v[0], fallos=v[0] - v[1]) for m, v in sorted(tm.items())}
    res.append(dict(patron=label(k), mercado=k[0], entreno=dict(apuestas=n, acierto=round(100 * w / n, 2)),
                    prueba=dict(apuestas=tn, fallos=tn - tw, acierto=round(100 * tw / tn, 2)),
                    cuotaMinima=round(tn / tw, 3), cuotaMedia=round(cuota, 3) if cuota else None,
                    beneficioPrueba=round(100 * (tw * (cuota - 1) - (tn - tw))) if cuota else None,
                    mesesSinFallos=sum(1 for v in meses.values() if v["fallos"] == 0), mesesTotales=len(meses), meses=meses))
res.sort(key=lambda o: (-o["prueba"]["acierto"], -o["prueba"]["apuestas"]))
# mejor grupo por mercado (el de más acierto en la prueba con al menos 150 apuestas)
mejor = {}
for o in res:
    if o["prueba"]["apuestas"] >= 150 and o["mercado"] not in mejor: mejor[o["mercado"]] = o
# todo el mercado sin filtrar
base = {}
for k, (n, w, sc) in stats.items():
    if k[1:] == ("*", "*", "*"):
        tm = test.get(k, {}); tn = sum(v[0] for v in tm.values()); tw = sum(v[1] for v in tm.values())
        base[k[0]] = dict(entreno=round(100 * w / n, 2), prueba=round(100 * tw / tn, 2), apuestasPrueba=tn, fallosPrueba=tn - tw)
# Reglas para los picks diarios: >= 95 % en entreno y >= 97.5 % a ciegas, con 150+ apuestas de prueba
reglas = []
for k, (n, w, sc) in stats.items():
    if n < 300 or w / n < 0.95: continue
    tm = test.get(k, {}); tn = sum(v[0] for v in tm.values()); tw = sum(v[1] for v in tm.values())
    if tn >= 150 and tw / tn >= 0.975:
        reglas.append(dict(mercado=k[0], liga=k[1], goles=k[2], favorito=k[3], acierto=round(100 * tw / tn, 2), apuestas=tn, fallos=tn - tw, patron=label(k)))
reglas.sort(key=lambda x: -x["acierto"])
out = dict(partidos=partidos, reglas=reglas, apuestasFicticias=total_apuestas, gruposProbados=len(stats), gruposQueSuperan93=len(res),
           base=base, mejorPorMercado=mejor, top=res[:60])
json.dump(out, open(OUT, "w"), ensure_ascii=False, indent=1)
print(f"partidos {partidos} · apuestas ficticias {total_apuestas:,} · grupos {len(stats):,} · grupos >=93 % en entreno con prueba {len(res)}")
print("== Mercado entero (entreno -> prueba):")
for m, v in base.items(): print(f"  {m:34s} {v['entreno']:6.2f}% -> {v['prueba']:6.2f}%  ({v['fallosPrueba']} fallos en {v['apuestasPrueba']})")
print("== Mejor grupo por mercado en la prueba a ciegas:")
for m, o in mejor.items():
    print(f"  {o['patron']}: entreno {o['entreno']['acierto']}% -> prueba {o['prueba']['acierto']}% ({o['prueba']['fallos']} fallos/{o['prueba']['apuestas']}) · cuota mín {o['cuotaMinima']} · cuota media {o['cuotaMedia']} · benef {o['beneficioPrueba']} · meses sin fallo {o['mesesSinFallos']}/{o['mesesTotales']}")
print("== Top 25:")
for o in res[:25]:
    print(f"  {o['patron']}: {o['entreno']['acierto']}% -> {o['prueba']['acierto']}% ({o['prueba']['fallos']}/{o['prueba']['apuestas']}) cuota mín {o['cuotaMinima']} media {o['cuotaMedia']} benef {o['beneficioPrueba']}")
