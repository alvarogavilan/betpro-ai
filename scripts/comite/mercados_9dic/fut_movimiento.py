"""Fútbol · movimiento apertura→cierre en AH y más/menos 2,5; se apuesta al CIERRE de Bet365 (la apertura ya es pasado).
Fronteras: TRAIN 2019-07..2021-06 · CHOOSE 2021-07..2022-06 · BLIND >= 2022-07-01."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd
from motor import liq_ah, evaluar, informe
df = pd.read_parquet("fd.parquet")
df = df[df.fecha >= "2019-07-01"].reset_index(drop=True)
tr = pd.Series(np.where(df.fecha < "2021-07-01", "T", np.where(df.fecha < "2022-07-01", "C", "B")), index=df.index)
TOP = {"E0", "SP1", "D1", "I1", "F1"}
G = {"todas": pd.Series(True, index=df.index), "top5": df.liga.isin(TOP), "resto": ~df.liga.isin(TOP)}
res = []
ok = df.ah.notna() & df.ahc.notna() & df.ahcH.notna() & df.ahcA.notna() & (df.ah_src == "B365")
mh = (df.hg - df.ag).values
cH = pd.Series(liq_ah(mh, df.ahc.fillna(0), df.ahcH.fillna(2)), index=df.index)
cA = pd.Series(liq_ah(-mh, -df.ahc.fillna(0), df.ahcA.fillna(2)), index=df.index)
haciaL = ok & (df.ahc < df.ah); haciaV = ok & (df.ahc > df.ah); igual = ok & (df.ahc == df.ah)
for gn, gm in G.items():
    res.append(evaluar(f"línea AH se mueve hacia local · {gn} · seguir (local)", "E AH cambio de línea", tr, cH, haciaL & gm))
    res.append(evaluar(f"línea AH se mueve hacia local · {gn} · contra (visitante)", "E AH cambio de línea", tr, cA, haciaL & gm))
    res.append(evaluar(f"línea AH se mueve hacia visitante · {gn} · seguir (visitante)", "E AH cambio de línea", tr, cA, haciaV & gm))
    res.append(evaluar(f"línea AH se mueve hacia visitante · {gn} · contra (local)", "E AH cambio de línea", tr, cH, haciaV & gm))
    for mag in (2, 3):
        big = (df.ah - df.ahc).abs() >= mag * 0.25
        res.append(evaluar(f"línea AH se mueve ≥{mag*0.25} · {gn} · seguir", "E AH cambio de línea", tr, pd.Series(np.where(df.ahc < df.ah, cH, cA), index=df.index), ok & big & (df.ahc != df.ah) & gm))
        res.append(evaluar(f"línea AH se mueve ≥{mag*0.25} · {gn} · contra", "E AH cambio de línea", tr, pd.Series(np.where(df.ahc < df.ah, cA, cH), index=df.index), ok & big & (df.ahc != df.ah) & gm))
def pj(a, b): return (1 / a) / (1 / a + 1 / b)
for fuente, (oH, oA, kH, kA) in {"B365": ("ahH", "ahA", "ahcH", "ahcA"), "Pinnacle": ("pahH", "pahA", "pcahH", "pcahA")}.items():
    dp = pj(df[kH], df[kA]) - pj(df[oH], df[oA])
    for u in (0.03, 0.05, 0.08):
        for gn in ("todas", "top5"):
            gm = G[gn]
            res.append(evaluar(f"AH misma línea, {fuente} p sube ≥{u} · {gn} · seguir", "F AH movimiento de precio", tr, pd.Series(np.where(dp > 0, cH, cA), index=df.index), igual & (dp.abs() >= u) & gm))
            res.append(evaluar(f"AH misma línea, {fuente} p sube ≥{u} · {gn} · contra", "F AH movimiento de precio", tr, pd.Series(np.where(dp > 0, cA, cH), index=df.index), igual & (dp.abs() >= u) & gm))
tot = df.hg + df.ag
okou = df.ovc.notna() & df.unc.notna()
cO = pd.Series(np.where(tot > 2.5, df.ovc.fillna(2) - 1, -1.0), index=df.index)
cU = pd.Series(np.where(tot < 2.5, df.unc.fillna(2) - 1, -1.0), index=df.index)
for fuente, (a, b, c, d) in {"B365": ("ov", "un", "ovc", "unc"), "Pinnacle": ("pov", "pun", "pcov", "pcun")}.items():
    dp = pj(df[c], df[d]) - pj(df[a], df[b])
    okf = okou & dp.notna() & ((df.ou_src == "B365") if fuente == "B365" else True)
    for u in (0.03, 0.05, 0.08):
        for gn in ("todas", "top5"):
            gm = G[gn]
            res.append(evaluar(f"OU2.5 {fuente} p(más) cambia ≥{u} · {gn} · seguir", "G OU movimiento", tr, pd.Series(np.where(dp > 0, cO, cU), index=df.index), okf & (dp.abs() >= u) & gm))
            res.append(evaluar(f"OU2.5 {fuente} p(más) cambia ≥{u} · {gn} · contra", "G OU movimiento", tr, pd.Series(np.where(dp > 0, cU, cO), index=df.index), okf & (dp.abs() >= u) & gm))
informe(res, "Fútbol movimiento apertura→cierre (AH/OU)", "res_fut_movimiento.csv")
