"""1ª parte: Poisson ajustado a 1X2 + más/menos 2,5 de Pinnacle apertura -> probabilidades de descanso (HT).
NO hay cuotas reales de 1ª parte en los CSV: solo se mide la calibración y la cuota justa mínima que habría que encontrar.
Uso: python3 -I primera_parte.py datos.pkl"""
import sys, numpy as np, pandas as pd
from math import factorial
X = pd.read_pickle(sys.argv[1])
X = X[X[["PSH", "PSD", "PSA", "PO", "PU", "HTHG", "HTAG"]].notna().all(axis=1)].copy()
inv = 1 / X[["PSH", "PSD", "PSA"]].values; F = inv / inv.sum(1, keepdims=True)
io = 1 / X[["PO", "PU"]].values; FO = io[:, 0] / io.sum(1)
K = 11; fac = np.array([factorial(k) for k in range(K)], float)
def probs(lh, la):
    ph = np.exp(-lh)[..., None] * lh[..., None] ** np.arange(K) / fac; pa = np.exp(-la)[..., None] * la[..., None] ** np.arange(K) / fac
    M = ph[..., :, None] * pa[..., None, :]
    i, j = np.meshgrid(np.arange(K), np.arange(K), indexing="ij")
    return (M * (i > j)).sum((-1, -2)), (M * (i == j)).sum((-1, -2)), (M * (i + j > 2.5)).sum((-1, -2))
g = np.arange(0.1, 4.0, 0.04); LH, LA = np.meshgrid(g, g, indexing="ij"); LH, LA = LH.ravel(), LA.ravel()
GH, GD, GO = probs(LH, LA); GA = 1 - GH - GD
best = np.empty(len(X), int)
T = np.column_stack([F[:, 0], F[:, 2], FO])
G = np.column_stack([GH, GA, GO])
for s in range(0, len(X), 2000):
    d = ((T[s:s + 2000, None, :] - G[None, :, :]) ** 2).sum(-1); best[s:s + 2000] = d.argmin(1)
X["lh"], X["la"] = LH[best], LA[best]
res = []
for Tm in sorted(X.temp.unique())[1:]:
    tr = X[X.temp < Tm]
    f = (tr.HTHG + tr.HTAG).sum() / (tr.FTHG + tr.FTAG).sum()  # fracción de goles en 1ª parte, solo pasado
    te = X[X.temp == Tm]
    h, d, o = probs(f * te.lh.values, f * te.la.values)
    # más de 0,5 y 1,5 goles en 1ª parte
    lam = f * (te.lh.values + te.la.values); p05 = 1 - np.exp(-lam); p15 = 1 - np.exp(-lam) * (1 + lam)
    ht = te.HTHG + te.HTAG
    res.append(dict(temp=int(Tm), f=round(f, 3), n=len(te), pEmpHT=round(d.mean(), 4), realEmpHT=round((te.HTHG == te.HTAG).mean(), 4),
                    pLocHT=round(h.mean(), 4), realLocHT=round((te.HTHG > te.HTAG).mean(), 4),
                    pO05=round(p05.mean(), 4), realO05=round((ht > 0.5).mean(), 4), pO15=round(p15.mean(), 4), realO15=round((ht > 1.5).mean(), 4)))
print(pd.DataFrame(res).to_string())
