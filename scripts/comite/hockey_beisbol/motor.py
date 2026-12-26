"""Motor común: fases 1/2/3, el CIEGO solo se imprime si ENTRENO y ELEGIR dan ROI > 0 y z > 1. Memoria = media encogida previa."""
import numpy as np, pandas as pd
N = [0, 0]
def inf(u):
    u = np.asarray(u, float); u = u[~np.isnan(u)]; n = len(u)
    return (n, 100 * (u > 0).sum() / max(1, (u != 0).sum()), 100 * u.mean(), u.mean() / (u.std(ddof=1) / n ** .5)) if n > 20 and u.std() > 0 else (n, np.nan, np.nan, np.nan)
tx = lambda r: f'n {r[0]:5d} {r[1]:4.1f}% {r[2]:+6.1f}% z {r[3]:+5.2f}'
def prueba(nom, m1, m2, m3, u, temp):
    """m1/m2/m3: máscaras por fase ya con su umbral; u: ganancia por unidad"""
    u = np.asarray(u, float); N[0] += 1; a, b = inf(u[m1]), inf(u[m2])
    pasa = a[3] > 1 and b[3] > 1; s = f'{nom:62s} | {tx(a)} | {tx(b)}'
    if pasa:
        N[1] += 1; c = inf(u[m3]); g = pd.Series(u[m3]).groupby(np.asarray(temp)[m3]).agg(['mean', 'count'])
        s += f' | CIEGO {tx(c)} ' + ' '.join(f'{int(y)}:{100*r["mean"]:+.0f}({int(r["count"])})' for y, r in g.iterrows()) + ('  *** MIRAR' if c[3] > 1.65 else '')
    print(s, flush=True); return pasa
def fija(nom, m, u, f, temp):
    m = np.asarray(m, bool); f = np.asarray(f); return prueba(nom, m & (f == 1), m & (f == 2), m & (f == 3), u, temp)
def memo(k, zz, dia, vm, K):
    """k: categoría (texto o None) por partido, ordenado por día; solo usa días ANTERIORES. Devuelve media encogida y nº previo"""
    H = {}; n = len(zz); o = np.full(n, np.nan); c = np.zeros(n); kk = list(k); i = 0
    while i < n:
        j = i
        while j < n and dia[j] == dia[i]: j += 1
        for r in range(i, j):
            if isinstance(kk[r], str) and kk[r] in H:
                S, Q, d = H[kk[r]]; w = .5 ** ((dia[i] - d) / vm); o[r] = S * w / (Q * w + K); c[r] = Q
        for r in range(i, j):
            if isinstance(kk[r], str) and not np.isnan(zz[r]):
                S, Q, d = H.get(kk[r], (0., 0., dia[i])); w = .5 ** ((dia[i] - d) / vm); H[kk[r]] = (S * w + zz[r], Q * w + 1, dia[i])
        i = j
    return o, c
def memorias(nom, p, f, uM, uO, temp, q=.1):
    f = np.asarray(f); v = ~np.isnan(p) & (p != 0)
    for lado, u in (('Menos', uM), ('Más', uO)):
        t = lambda e: np.quantile(p[v & (f == e)], q if lado == 'Menos' else 1 - q) if (v & (f == e)).sum() > 50 else np.nan
        s = lambda e, x: v & (f == e) & ((p <= x) if lado == 'Menos' else (p >= x)); t1, t2 = t(1), t(2)
        prueba(f'{nom} {lado}', s(1, t1), s(2, t1), s(3, t2), u, temp)
def total(z, qo, qu):
    return np.where(np.isnan(z), np.nan, np.where(z < 0, qu - 1, np.where(z > 0, -1, 0))), np.where(np.isnan(z), np.nan, np.where(z > 0, qo - 1, np.where(z < 0, -1, 0)))
am = lambda a: np.where(np.abs(a) >= 100, np.where(np.asarray(a, float) > 0, 1 + np.asarray(a, float) / 100, 1 + 100 / np.maximum(np.abs(np.asarray(a, float)), 1)), np.nan)
def fin(t): print(f'\n{t}: variantes {N[0]} · pasan ENTRENO+ELEGIR {N[1]} (azar ~{N[0]*.0252:.1f})')
