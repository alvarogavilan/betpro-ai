"""Fútbol · AH y más/menos 2,5 PRE-PARTIDO (apertura) por tramo de línea/cuota, grupo de ligas y liga.
Fronteras fijadas antes de mirar: TRAIN < 2017-07-01 · CHOOSE 2017-07-01..2021-06-30 · BLIND >= 2021-07-01 (todo B365)."""
import sys, numpy as np, pandas as pd
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from motor import liq_ah, evaluar, informe
df = pd.read_parquet("fd.parquet")
tr = np.where(df.fecha < "2017-07-01", "T", np.where(df.fecha < "2021-07-01", "C", "B"))
tr = pd.Series(tr, index=df.index)
TOP = {"E0", "SP1", "D1", "I1", "F1"}; BAJ = {"E2", "E3", "EC", "SC1", "SC2", "SC3"}
grp = df.liga.map(lambda l: "top5" if l in TOP else ("bajas" if l in BAJ else "medias"))
G = {"todas": pd.Series(True, index=df.index), "top5": grp == "top5", "medias": grp == "medias", "bajas": grp == "bajas"}
res = []
# ---- AH ----
okah = df.ah.notna() & df.ahH.notna() & df.ahA.notna()
mh = (df.hg - df.ag).values
pH = pd.Series(liq_ah(mh, df.ah.fillna(0), df.ahH.fillna(2)), index=df.index)
pA = pd.Series(liq_ah(-mh, -df.ah.fillna(0), df.ahA.fillna(2)), index=df.index)
h = df.ah
tramos = {"<=-1.5": h <= -1.5, "-1.25/-1": (h >= -1.25) & (h <= -1), "-0.75": h == -0.75, "-0.5": h == -0.5,
          "-0.25": h == -0.25, "0": h == 0, "+0.25": h == 0.25, "+0.5": h == 0.5, ">=+0.75": h >= 0.75}
for tn, tm in tramos.items():
    for gn, gm in G.items():
        for lado, p in (("local", pH), ("visitante", pA)):
            res.append(evaluar(f"AH local {tn} · {gn} · apostar {lado}", "A AH tramo de línea", tr, p, okah & tm & gm))
for lg in sorted(df.liga.unique()):
    for fav in ("local favorito (h<0)", "local no favorito (h>=0)"):
        fm = (h < 0) if fav.startswith("local fav") else (h >= 0)
        for lado, p in (("local", pH), ("visitante", pA)):
            res.append(evaluar(f"AH {lg} · {fav} · apostar {lado}", "B AH por liga", tr, p, okah & fm & (df.liga == lg)))
# ---- más/menos 2,5 ----
okou = df.ov.notna() & df.un.notna()
tot = df.hg + df.ag
pO = pd.Series(np.where(tot > 2.5, df.ov.fillna(2) - 1, -1.0), index=df.index)
pU = pd.Series(np.where(tot < 2.5, df.un.fillna(2) - 1, -1.0), index=df.index)
po = (1 / df.ov) / (1 / df.ov + 1 / df.un)
tq = {"p(más)<0.45": po < .45, "0.45-0.52": (po >= .45) & (po < .52), "0.52-0.58": (po >= .52) & (po < .58), ">=0.58": po >= .58}
for tn, tm in tq.items():
    for gn, gm in G.items():
        for lado, p in (("más", pO), ("menos", pU)):
            res.append(evaluar(f"OU2.5 {tn} · {gn} · {lado}", "C OU tramo de cuota", tr, p, okou & tm & gm))
for lg in sorted(df.liga.unique()):
    for alto in ("p(más)>=0.5", "p(más)<0.5"):
        am = (po >= .5) if alto.endswith(">=0.5") else (po < .5)
        for lado, p in (("más", pO), ("menos", pU)):
            res.append(evaluar(f"OU2.5 {lg} · {alto} · {lado}", "D OU por liga", tr, p, okou & am & (df.liga == lg)))
informe(res, "Fútbol AH/OU estructura (apertura)", "res_fut_estructura.csv")
