"""Bloque C: ¿qué liga tiene el mercado peor calibrado? Ganador, última operación previa (media de los dos lados), Polymarket y Kalshi.
Uso: python3 calibracion.py <ml.pkl> [ml_kalshi.pkl …]"""
import sys, pickle, collections
import numpy as np


def logit(p): return np.log(p / (1 - p))


def ajuste(X, y, pasos=50):
    b = np.zeros(X.shape[1])
    for _ in range(pasos):
        p = 1 / (1 + np.exp(-X @ b)); W = p * (1 - p); H = X.T @ (X * W[:, None]) + 1e-9 * np.eye(len(b)); b = b + np.linalg.solve(H, X.T @ (y - p))
    return b, np.sqrt(np.diag(np.linalg.inv(H)))


print(f"{'liga':34s} {'n':>5s} {'pend.':>6s} {'z(p≠1)':>7s} {'local pp':>8s} {'z':>5s} {'no fav pp':>9s} {'z':>5s} {'horq. c':>7s} {'mueve c':>7s} {'mejora t60→cierre':>17s} {'$ previo med.':>13s}")
F = []
for f in sys.argv[1:]:
    d = pickle.load(open(f, 'rb')); fu = 'K' if 'kalshi' in f else 'P'
    for s in sorted(set(d['serie'])):
        x = (d['serie'] == s) & ~np.isnan(d['p0']) & np.isin(d['r0'], (0, 1))
        if x.sum() < 100: continue
        p, r = np.clip(d['p0'][x], .02, .98), d['r0'][x]
        ca = d['us'][x] if len(d['us']) == len(x) else np.zeros(x.sum(), bool)       # True: el local es el lado 1
        ph, rh = np.where(ca, 1 - p, p), np.where(ca, 1 - r, r); pf, rf = np.maximum(p, 1 - p), np.where(p >= .5, r, 1 - r)
        b, se = ajuste(np.c_[np.ones(len(p)), logit(ph)], rh)
        dh = (rh - ph); df = pf - rf; z = lambda v: v.mean() / v.std(ddof=1) * len(v) ** .5
        t, e = d['t0'][x], d['e0'][x]; k = ~np.isnan(t) & ~np.isnan(e); ll = lambda q, y: -np.mean(y * np.log(q) + (1 - y) * np.log(1 - q))
        gan = ll(np.clip(e[k], .02, .98), r[k]) - ll(p[k], r[k]) if k.sum() > 60 else np.nan
        F.append((abs((b[1] - 1) / se[1]), f"{fu + ' ' + s:34s} {len(p):5d} {b[1]:6.2f} {(b[1] - 1) / se[1]:+7.2f} {100 * dh.mean():+8.1f} {z(dh):+5.1f} {100 * df.mean():+9.1f} {z(df):+5.1f} {100 * np.nanmedian(d['dos'][x]):7.1f} {100 * np.nanmean(abs(t - e)[k]) if k.any() else np.nan:7.1f} {gan:17.4f} {np.median(d['vpre'][x]):13.0f}"))
for _, l in sorted(F, reverse=True): print(l)
print('pend. >1: el favorito gana más de lo que dice el precio; <1: menos. «mueve»: cambio medio del precio entre −48/−20 h y −1 h. «mejora»: pérdida logarítmica que se recorta de un momento al otro (cuanta más, más floja la apertura).')
