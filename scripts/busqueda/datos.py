"""Tabla de partidos (football-data, 22 ligas, 2019-2026) con variables conocidas ANTES de empezar y, si se cruza con
fc.json, el minuto de cada gol. Uso: python3 datos.py <carpeta_fd> <fc.json> <salida.pkl>"""
import csv, glob, json, os, sys, math
from collections import defaultdict, deque
import pandas as pd, numpy as np
FD, FC, OUT = sys.argv[1:4]
def f_(x):
    try: v = float(x); return v if v > 0 else np.nan
    except Exception: return np.nan
rows = []
for f in glob.glob(os.path.join(FD, "*_*.csv")):
    b = os.path.basename(f)
    if b.startswith("new"): continue
    div = b.split("_")[0]
    for r in csv.DictReader(open(f, encoding="utf-8-sig", errors="ignore")):
        try:
            d, m, y = r["Date"].split("/"); y = int(y) + (2000 if len(y) == 2 else 0); fecha = y * 10000 + int(m) * 100 + int(d)
            fthg, ftag, hthg, htag = int(r["FTHG"]), int(r["FTAG"]), int(r["HTHG"]), int(r["HTAG"])
        except Exception: continue
        g = lambda k: f_(r.get(k))
        rows.append(dict(div=div, fecha=fecha, hora=r.get("Time", ""), local=r["HomeTeam"], visit=r["AwayTeam"], fthg=fthg, ftag=ftag, hthg=hthg, htag=htag,
            hs=g("HS"), as_=g("AS"), hst=g("HST"), ast=g("AST"), hc=g("HC"), ac=g("AC"),
            oH=g("B365CH") if not math.isnan(g("B365CH")) else g("B365H"), oD=g("B365CD") if not math.isnan(g("B365CD")) else g("B365D"),
            oA=g("B365CA") if not math.isnan(g("B365CA")) else g("B365A"),
            oO=g("B365C>2.5") if not math.isnan(g("B365C>2.5")) else g("B365>2.5"), oU=g("B365C<2.5") if not math.isnan(g("B365C<2.5")) else g("B365<2.5"),
            oO_ap=g("B365>2.5"), oU_ap=g("B365<2.5"), oH_ap=g("B365H"), oA_ap=g("B365A"),
            mxO=g("MaxC>2.5"), mxU=g("MaxC<2.5"), avO=g("AvgC>2.5"), avU=g("AvgC<2.5"), mxH=g("MaxCH"), mxD=g("MaxCD"), mxA=g("MaxCA"),
            avH=g("AvgCH"), avD=g("AvgCD"), avA=g("AvgCA"), ahh=g("AHCh") if not math.isnan(g("AHCh")) else g("AHh")))
D = pd.DataFrame(rows).sort_values(["fecha", "hora"]).reset_index(drop=True)
# probabilidades del mercado sin margen
s = 1 / D.oH + 1 / D.oD + 1 / D.oA
D["pH"], D["pD"], D["pA"] = (1 / D.oH) / s, (1 / D.oD) / s, (1 / D.oA) / s
D["pO"] = (1 / D.oO) / (1 / D.oO + 1 / D.oU)
D["pO_ap"] = (1 / D.oO_ap) / (1 / D.oO_ap + 1 / D.oU_ap)
D["movO"] = D.pO - D.pO_ap                           # movimiento de la cuota hasta el cierre
D["movH"] = (1 / D.oH) - (1 / D.oH_ap)
def lam(p):
    if not (p > 0): return np.nan
    lo, hi = 0.2, 7.0
    for _ in range(40):
        mid = (lo + hi) / 2; q = 1 - math.exp(-mid) * (1 + mid + mid * mid / 2)
        lo, hi = (mid, hi) if q < p else (lo, mid)
    return (lo + hi) / 2
D["lamT"] = D.pO.map(lam)
D["fav"] = D[["pH", "pA"]].max(axis=1); D["dif"] = D.pH - D.pA
# ---- variables de forma (solo partidos anteriores)
N = 10
hist = defaultdict(lambda: deque(maxlen=N)); histv = defaultdict(lambda: deque(maxlen=N)); liga = defaultdict(lambda: deque(maxlen=300))
feats = defaultdict(list)
def med(dq, i):
    v = [x[i] for x in dq if not (isinstance(x[i], float) and math.isnan(x[i]))]
    return sum(v) / len(v) if v else np.nan
NOMS = ["gf", "gc", "g1f", "g1c", "sf", "sc", "stf", "stc", "cf", "cc", "h1", "o25", "btts"]
for r in D.itertuples():
    for lado, eq, venue in (("l", r.local, "H"), ("v", r.visit, "A")):
        h = hist[(r.div, eq)]
        for i, n in enumerate(NOMS): feats[f"{lado}_{n}"].append(med(h, i))
        feats[f"{lado}_n"].append(len(h))
        hv = histv[(r.div, eq, venue)]; feats[f"{lado}_h1_sede"].append(med(hv, 0)); feats[f"{lado}_g1f_sede"].append(med(hv, 1))
    L = liga[r.div]; feats["liga_h1"].append(med(L, 0)); feats["liga_o25"].append(med(L, 1)); feats["liga_g1"].append(med(L, 2)); feats["liga_n"].append(len(L))
    h1 = int(r.hthg + r.htag > 0); o25 = int(r.fthg + r.ftag > 2); bt = int(r.fthg > 0 and r.ftag > 0)
    hist[(r.div, r.local)].append((r.fthg, r.ftag, r.hthg, r.htag, r.hs, r.as_, r.hst, r.ast, r.hc, r.ac, h1, o25, bt))
    hist[(r.div, r.visit)].append((r.ftag, r.fthg, r.htag, r.hthg, r.as_, r.hs, r.ast, r.hst, r.ac, r.hc, h1, o25, bt))
    histv[(r.div, r.local, "H")].append((h1, r.hthg)); histv[(r.div, r.visit, "A")].append((h1, r.htag))
    liga[r.div].append((h1, o25, r.hthg + r.htag))
for k, v in feats.items(): D[k] = v
D["mes"] = (D.fecha // 100) % 100
D["dow"] = pd.to_datetime(D.fecha.astype(str), format="%Y%m%d").dt.dayofweek
# ---- minutos de gol desde fc.json (fecha + local)
fc = json.load(open(FC, encoding="utf-8"))
NOM = [n for n, l in fc["equipos"]]
mins = {}
for p in fc["partidos"]:
    if p[8] is None or p[4] is None: continue
    mins[(p[1], NOM[p[2]])] = (p[4] + p[5], sorted(int(x) for x in p[8].split(",")) if p[8] else [])
def prim(r):
    v = mins.get((r.fecha, r.local))
    if v is None or v[0] != r.hthg + r.htag: return np.nan
    return v[1][0] if v[1] and v[0] > 0 else 99      # minuto del 1er gol de la 1ª parte (99 = no hubo)
D["min1"] = [prim(r) for r in D.itertuples()]
D.to_pickle(OUT)
print(len(D), "partidos ·", D.min1.notna().sum(), "con minuto de gol ·", D.fecha.min(), "-", D.fecha.max())
