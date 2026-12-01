"""Utilidades comunes: carga, probabilidades de mercado, partición temporal, métricas."""
import math, numpy as np, pandas as pd
T_FIT, T_SEL, T_END = "2024-07-01", "2025-07-01", "2026-12-01"

def devig3(a, b, c):
    s = 1 / a + 1 / b + 1 / c
    return (1 / a) / s, (1 / b) / s, (1 / c) / s

def lam_from_pO(p):
    p = np.asarray(p, float); out = np.full(p.shape, np.nan)
    lo = np.full(p.shape, .2); hi = np.full(p.shape, 7.)
    for _ in range(45):
        mid = (lo + hi) / 2; q = 1 - np.exp(-mid) * (1 + mid + mid * mid / 2)
        lo = np.where(q < p, mid, lo); hi = np.where(q < p, hi, mid)
    out = (lo + hi) / 2; out[~(p > 0)] = np.nan
    return out

def cargar(path):
    D = pd.read_pickle(path)
    D["main"] = ~D["div"].str.startswith("new")
    # mercado de referencia para el modelo: Bet365 cierre; en ligas 'new' antes de 2025 no hay Bet365 -> media de cierre
    use = D.oH.notna() & D.oD.notna() & D.oA.notna()
    qH = np.where(use, D.oH, D.mH); qD = np.where(use, D.oD, D.mD); qA = np.where(use, D.oA, D.mA)
    D["pH"], D["pD"], D["pA"] = devig3(qH, qD, qA)
    D["pO"] = (1 / D.oO) / (1 / D.oO + 1 / D.oU)
    D["lamT"] = lam_from_pO(D.pO.values)
    D["fH"], D["fD"], D["fA"] = devig3(D.bH, D.bD, D.bA)
    D["fO"] = (1 / D.bO) / (1 / D.bO + 1 / D.bU)
    D["yH"] = (D.fh > D.fa).astype(int); D["yD"] = (D.fh == D.fa).astype(int); D["yA"] = (D.fh < D.fa).astype(int)
    D["yO"] = ((D.fh + D.fa) > 2).astype(int); D["yU"] = 1 - D.yO
    D["y1"] = np.where(D.hh.notna(), ((D.hh + D.ha) > 0).astype(float), np.nan)
    # primera temporada de cada liga = calentamiento (sin temporada anterior)
    first = D.groupby("div").tem.transform("min")
    D["warm"] = D.tem == first
    D["divc"] = D["div"].astype("category")
    D["periodo"] = np.where(D.fecha < T_FIT, "fit", np.where(D.fecha < T_SEL, "sel", np.where(D.fecha < T_END, "test", "x")))
    return D

def ll(p, y):
    p = np.clip(p, 1e-4, 1 - 1e-4); return -(y * np.log(p) + (1 - y) * np.log(1 - p))

def logit(p):
    p = np.clip(p, 1e-4, 1 - 1e-4); return np.log(p / (1 - p))

def roi_tab(s, y, o):
    """s: DataFrame selección; y: columna resultado; o: columna cuota"""
    s = s[s[o].notna()]
    if len(s) == 0: return dict(n=0)
    pnl = s[y] * s[o] - 1
    m = pnl.groupby(s.fecha.dt.to_period("M")).sum()
    se = pnl.std(ddof=1) / math.sqrt(len(s)) if len(s) > 1 else np.nan
    return dict(n=int(len(s)), acierto=round(100 * s[y].mean(), 1), cuota=round(s[o].mean(), 2), roi=round(100 * pnl.mean(), 1),
                z=round(pnl.mean() / se, 2) if se and se > 0 else np.nan, meses_verdes=f"{int((m > 0).sum())}/{len(m)}")
