"""Paga, fases y registro de variantes. El CIEGO no se imprime si la variante no pasa ENTRENO y ELEGIR."""
import numpy as np, pandas as pd
RES = []
def paga(z, q=1.909): z = np.asarray(z, float); return np.where(np.isnan(z), np.nan, np.where(z > 0, q - 1, np.where(z < 0, -1., 0.)))
def est(u):
    u = np.asarray(u, float); u = u[~np.isnan(u)]; n = len(u)
    return (n, 100 * u.mean(), u.mean() / (u.std(ddof=1) / n ** .5), 100 * (u > 0).sum() / max(1, (u != 0).sum())) if n > 5 and u.std() > 0 else (n, np.nan, 0., np.nan)
tx = lambda e: 'n%5d %+6.1f%% z%+5.2f ac %4.1f%%' % (e[0], e[1], e[2], e[3])
def reg(nom, m, z, f, temp, nmin=30, abrir=True):
    """m = máscara, z = puntos a favor de la apuesta, f = fase 1/2/3"""
    m = np.asarray(pd.Series(np.asarray(m)).fillna(False).astype(bool)) & ~np.isnan(np.asarray(z, float)); z = np.asarray(z, float); u = paga(z)
    a, b = est(u[m & (f == 1)]), est(u[m & (f == 2)]); ok = min(a[0], b[0]) >= nmin and a[1] > 0 and b[1] > 0 and a[2] > 1 and b[2] > 1
    t = f"{'>>' if ok else '  '} {nom:58s} ENT {tx(a)} | ELE {tx(b)}"
    if ok and abrir:
        k = m & (f == 3); c = est(u[k]); yy = {int(y): round(100 * np.nanmean(u[k & (temp == y)])) for y in np.unique(temp[k])}
        t += f" | CIEGO {tx(c)} {yy}" + f' | cuota-3% {100 * np.nanmean(paga(z[k], 1.909 * .97)):+.1f} medio punto {est(paga(z[k] - .5))[1]:+.1f}'
    print(t); RES.append((nom, a, b, ok)); return m
def ridge(d, F, y, l=100., rec=30):
    X = d[F].values.astype(float); mu, sd = X.mean(0), X.std(0) + 1e-9; X = (X - mu) / sd; t = d[y].clip(-rec, rec).values; b = np.linalg.solve(X.T @ X + l * np.eye(len(F)), X.T @ (t - t.mean())); m = t.mean()
    return (lambda q: m + ((q[F].values.astype(float) - mu) / sd) @ b), dict(zip(F, np.round(b, 2)))
def cv(d, ent, F, y, temp, **k):
    """predicción: fuera de ENTRENO con todo ENTRENO; dentro, dejando fuera cada temporada"""
    ok = d[F].notna().all(axis=1) & d[y].notna(); E = d[ok & ent]; f, b = ridge(E, F, y, **k); p = np.full(len(d), np.nan); j = d[F].notna().all(axis=1).values; p[j] = f(d[j])
    for t in E[temp].unique(): q = (j & ent & (d[temp] == t).values); p[q] = ridge(E[E[temp] != t], F, y, **k)[0](d[q])
    return p, b
def fin(): print(f'\nvariantes {len(RES)} · pasan las dos primeras {sum(r[3] for r in RES)} · por azar se esperan ~{.025 * len(RES):.1f}')
