"""Fases, memoria y examen común. El tramo ciego solo se calcula para lo que gana con z > 1 en las dos primeras."""
import numpy as np, pandas as pd
N = [0]; PASAN = []


def fases(D, c1, c2): return np.where(D.temp <= c1, 1, np.where(D.temp <= c2, 2, 3))


def apuestas(D):
    D['uM'] = np.where(D.pts < D.to, D.qu - 1, np.where(D.pts > D.to, -1, 0.)); D['uO'] = np.where(D.pts > D.to, D.qo - 1, np.where(D.pts < D.to, -1, 0.))
    if 'sp' in D:
        x = D.ph - D.pa + D.sp; D['uH'] = np.where(x > 0, D.qh - 1, np.where(x < 0, -1, 0.)); D['uV'] = np.where(x < 0, D.qa - 1, np.where(x > 0, -1, 0.)); D.loc[D.sp.isna(), ['uH', 'uV']] = np.nan
    D.loc[D.to.isna(), ['uM', 'uO']] = np.nan
    D['z'] = (D.pts - D.to).clip(-45, 45); D['dia'] = (D.fecha - pd.Timestamp('2000-01-01')).dt.days
    return D


def inf(u):
    u = pd.Series(u).dropna(); n = len(u)
    return (n, 100 * (u > 0).sum() / max(1, (u != 0).sum()), 100 * u.mean(), u.mean() / (u.std() / n ** .5)) if n >= 20 else (n, 0, 0, 0)


tx = lambda r: f'n {r[0]:5d} {r[1]:4.1f}% {r[2]:+5.1f}% z {r[3]:+.2f}'


def memo(k, dia, val, vm=1e9, K=10):
    """media encogida de val por categoría con días ANTERIORES (k: categoría o None)"""
    H = {}; o = np.full(len(k), np.nan); i = 0; n = len(k); k = list(k); dia = np.asarray(dia); val = np.asarray(val, float)
    while i < n:
        j = i
        while j < n and dia[j] == dia[i]: j += 1
        for r in range(i, j):
            if isinstance(k[r], str) and k[r] in H: S, M, d = H[k[r]]; w = .5 ** ((dia[i] - d) / vm); o[r] = S * w / (M * w + K)
        for r in range(i, j):
            if isinstance(k[r], str) and val[r] == val[r]: S, M, d = H.get(k[r], (0, 0, dia[i])); w = .5 ** ((dia[i] - d) / vm); H[k[r]] = (S * w + val[r], M * w + 1, dia[i])
        i = j
    return o


def fila(nom, D, sel, u, sel3=None, nmin=30, siempre=False):
    """sel: máscara (fija) o función fase→máscara; imprime e informa del ciego solo si pasa"""
    N[0] += 1; f = sel if callable(sel) else lambda x: sel
    r = [inf(D[u][(D.f == x) & f(x)]) for x in (1, 2)]; pasa = all(x[0] >= nmin and x[3] > 1 and x[2] > 0 for x in r)
    if pasa:
        g = D[(D.f == 3) & f(3)]; c = inf(g[u]); PASAN.append((nom, u, *c))
    if pasa or siempre: print(f'{nom:62s} {u} | {tx(r[0])} | {tx(r[1])}' + (' | CIEGO ' + tx(c) + '  ' + ' '.join(f'{y}:{100 * x.mean():+.0f}({len(x)})' for y, x in g.groupby('temp')[u]) if pasa else ''))


def cola(nom, D, p, q=.1, lados=(('bajo', 'uM'), ('alto', 'uO')), **k):
    """corte = percentil q de la fase anterior (en entreno, el propio)"""
    p = np.asarray(p, float); ok = ~np.isnan(p) & D.uM.notna().values
    for l, u in lados:
        c = {x: np.nanquantile(p[ok & (D.f == max(1, x - 1)).values], q if l == 'bajo' else 1 - q) for x in (1, 2, 3)}
        fila(f'{nom} [{l} {q:.0%}]', D, lambda x: ok & ((p <= c[x]) if l == 'bajo' else (p >= c[x])), u, **k)


def fin():
    print(f'\nvariantes {N[0]} · pasan a ciego {len(PASAN)} (por azar ~{N[0] * .025:.1f})')
    for x in PASAN: print('  ', x[0], x[1], tx(x[2:]))
