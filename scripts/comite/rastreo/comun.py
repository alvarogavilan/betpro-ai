"""Motor: fases 1/2/3; el CIEGO solo se imprime si ENTRENO y ELEGIR dan z > 1."""
import numpy as np, pandas as pd
R = {}
HUSO = {**dict.fromkeys('CT DE FL GA IN KY ME MD MA MI NH NJ NY NC OH PA RI SC VT VA WV DC ON QC'.split(), 'America/New_York'),
        **dict.fromkeys('AL AR IL IA KS LA MN MS MO NE ND OK SD TN TX WI MB'.split(), 'America/Chicago'),
        **dict.fromkeys('CO ID MT NM UT WY AB'.split(), 'America/Denver'), 'AZ': 'America/Phoenix',
        **dict.fromkeys('CA NV OR WA BC'.split(), 'America/Los_Angeles'), 'HI': 'Pacific/Honolulu', 'AK': 'America/Anchorage', 'PR': 'America/Puerto_Rico', 'Bahamas': 'America/Nassau'}
def inf(u):
    u = np.asarray(u, float); u = u[~np.isnan(u)]; n = len(u)
    return (n, 100 * (u > 0).sum() / max(1, (u != 0).sum()), 100 * u.mean(), u.mean() / (u.std(ddof=1) / n ** .5)) if n > 15 and u.std() > 0 else (n, np.nan, np.nan, np.nan)
tx = lambda r: f'n {r[0]:5d} {r[1]:5.1f}% {r[2]:+6.1f}% z {r[3]:+5.2f}'
def prueba(idea, nom, m, u, f, temp):
    m = np.nan_to_num(np.asarray(m, float)).astype(bool); u = np.asarray(u, float); f = np.asarray(f); a, b = inf(u[m & (f == 1)]), inf(u[m & (f == 2)])
    pasa = a[3] > 1 and b[3] > 1; s = f'{nom:66s} | {tx(a)} | {tx(b)}'; R[(idea, nom)] = pasa
    if pasa:
        k = m & (f == 3); c = inf(u[k]); g = pd.Series(u[k]).groupby(np.asarray(temp)[k]).agg(['mean', 'count'])
        s += f' | CIEGO {tx(c)}  ' + ' '.join(f'{int(y)}:{100*r["mean"]:+.0f}({int(r["count"])})' for y, r in g.iterrows())
    print(s, flush=True)
def lados(idea, nom, m, D, cols):
    for c, n in cols: prueba(idea, f'{nom} → {n}', m, D[c], D.f, D.temp)
TOT = [('uM', 'Menos'), ('uO', 'Más')]; TODO = [('uL', 'local'), ('uV', 'visitante')] + TOT
def fin(t): print(f'\n{t}: variantes {len(R)} · pasan ENTRENO+ELEGIR {sum(R.values())} (azar ~{.0252*len(R):.1f})\n'); R.clear()
def memo(k, z, dia, K):
    """media encogida solo con días ANTERIORES (sin olvido)"""
    H = {}; n = len(z); o = np.full(n, np.nan); i = 0
    while i < n:
        j = i
        while j < n and dia[j] == dia[i]: j += 1
        for r in range(i, j):
            if k[r] is not None and k[r] in H: S, Q = H[k[r]]; o[r] = S / (Q + K)
        for r in range(i, j):
            if k[r] is not None and z[r] == z[r]: S, Q = H.get(k[r], (0., 0)); H[k[r]] = (S + z[r], Q + 1)
        i = j
    return o
