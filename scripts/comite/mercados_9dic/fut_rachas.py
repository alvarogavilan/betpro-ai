"""Fútbol · rachas por equipo en AH y en más/menos (proxy de «totales por equipo»), solo partidos previos.
TRAIN < 2017-07-01 · CHOOSE 2017-07-01..2021-06-30 · BLIND >= 2021-07-01 (cuota de apertura)."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd
from collections import defaultdict, deque
from motor import liq_ah, evaluar, informe
df = pd.read_parquet("fd.parquet")
df = df[df.ah.notna() & df.ahH.notna() & df.ov.notna() & df.un.notna()].reset_index(drop=True)
tr = pd.Series(np.where(df.fecha < "2017-07-01", "T", np.where(df.fecha < "2021-07-01", "C", "B")), index=df.index)
mh = (df.hg - df.ag).values
pH = liq_ah(mh, df.ah, df.ahH); pA = liq_ah(-mh, -df.ah, df.ahA)
tot = (df.hg + df.ag).values
pO = np.where(tot > 2.5, df.ov - 1, -1.0); pU = np.where(tot < 2.5, df.un - 1, -1.0)
cov = defaultdict(lambda: deque(maxlen=5)); ovs = defaultdict(lambda: deque(maxlen=5)); last = {}
F = {k: np.full(len(df), np.nan) for k in ("covH", "covA", "ovH", "ovA", "lastH", "lastA")}
for i, r in enumerate(df.itertuples()):
    kH, kA = (r.liga[:1], r.local), (r.liga[:1], r.visit)
    if len(cov[kH]) == 5: F["covH"][i] = sum(cov[kH]); F["ovH"][i] = sum(ovs[kH])
    if len(cov[kA]) == 5: F["covA"][i] = sum(cov[kA]); F["ovA"][i] = sum(ovs[kA])
    F["lastH"][i] = last.get(kH, np.nan); F["lastA"][i] = last.get(kA, np.nan)
    cov[kH].append(pH[i] > 0); cov[kA].append(pA[i] > 0)
    ovs[kH].append(tot[i] > 2.5); ovs[kA].append(tot[i] > 2.5)
    last[kH] = mh[i]; last[kA] = -mh[i]
TOP = df.liga.isin({"E0", "SP1", "D1", "I1", "F1"})
G = {"todas": pd.Series(True, index=df.index), "top5": TOP}
res = []
def lado(condH, condA, follow):
    """Apuesta al equipo que cumple la condición (follow) o a su rival; si cumplen los dos, se descarta."""
    cH, cA = pd.Series(condH, index=df.index), pd.Series(condA, index=df.index)
    sel = cH ^ cA
    p = np.where(cH, pH if follow else pA, pA if follow else pH)
    return pd.Series(p, index=df.index), sel
for nombre, (cH, cA) in {"cubrió AH ≥4 de 5": (F["covH"] >= 4, F["covA"] >= 4), "cubrió AH ≤1 de 5": (F["covH"] <= 1, F["covA"] <= 1),
                          "perdió por ≥3 el último": (F["lastH"] <= -3, F["lastA"] <= -3), "ganó por ≥3 el último": (F["lastH"] >= 3, F["lastA"] >= 3)}.items():
    for follow in (True, False):
        p, sel = lado(cH, cA, follow)
        for gn, gm in G.items():
            fam = "K AH racha de cubrir" if "cubrió" in nombre else "M AH tras goleada"
            res.append(evaluar(f"{nombre} · {gn} · {'a favor' if follow else 'en contra'}", fam, tr, p, sel & gm))
for nombre, cond in {"ambos ≥4 de 5 con más de 2,5": (F["ovH"] >= 4) & (F["ovA"] >= 4), "ambos ≤1 de 5 con más de 2,5": (F["ovH"] <= 1) & (F["ovA"] <= 1),
                     "suma ≥8 de 10": (F["ovH"] + F["ovA"]) >= 8, "suma ≤2 de 10": (F["ovH"] + F["ovA"]) <= 2}.items():
    c = pd.Series(cond, index=df.index)
    for ln, p in (("más", pO), ("menos", pU)):
        for gn, gm in G.items():
            res.append(evaluar(f"{nombre} · {gn} · {ln}", "L OU racha de equipos", tr, pd.Series(p, index=df.index), c & gm))
informe(res, "Fútbol rachas AH/OU por equipo", "res_fut_rachas.csv")
