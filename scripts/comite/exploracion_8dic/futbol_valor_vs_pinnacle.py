import glob, os, math, sys, numpy as np, pandas as pd, warnings; warnings.filterwarnings('ignore')
L = []
for f in sorted(glob.glob(os.path.join(sys.argv[1], '*.csv'))):
    try: d = pd.read_csv(f, encoding='latin-1', on_bad_lines='skip')
    except Exception: continue
    d['div'] = os.path.basename(f).split('_')[0]; L.append(d)
X = pd.concat(L, ignore_index=True).dropna(subset=['HomeTeam', 'FTHG', 'FTAG'])
X['fe'] = pd.to_datetime(X.Date, dayfirst=True, errors='coerce'); X = X.dropna(subset=['fe']).reset_index(drop=True)
X['y'] = X.fe.dt.year + (X.fe.dt.month >= 7)
n = lambda c: pd.to_numeric(X[c], errors='coerce') if c in X else pd.Series(np.nan, index=X.index)
tg = X.FTHG + X.FTAG
res = {'H': X.FTHG > X.FTAG, 'D': X.FTHG == X.FTAG, 'A': X.FTHG < X.FTAG, 'O': tg >= 3, 'U': tg <= 2}
def fair(cols):
    q = np.vstack([n(c) for c in cols]).T; ip = 1 / q; s = ip.sum(1, keepdims=True); return 1 / (ip / s)   # sin margen (proporcional)
def zr(x):
    x = x[~np.isnan(x)]; k = len(x)
    if k < 100: return k, float('nan'), 0.
    return k, 100 * x.mean(), x.mean() / x.std(ddof=1) * math.sqrt(k)
T = [(X.y <= 2016).values, X.y.between(2017, 2020).values, (X.y >= 2021).values]
print('partidos', len(X), '· entreno ≤2016, elegir 2017-20, CIEGO 2021-26')
APR = []
def prueba(nombre, sharp, soft, sel, edges=(0.0, 0.02, 0.04, 0.06, 0.10), maxq=None):
    F = fair(sharp); Q = np.vstack([n(c) for c in soft]).T
    filas = []
    for e in edges:
        pagos = np.full(len(X), np.nan)
        for j, s in enumerate(sel):
            v = Q[:, j] / F[:, j] - 1
            m = (v >= e) & ~np.isnan(v) & (Q[:, j] <= (maxq or 99))
            p = np.where(res[s].values, Q[:, j] - 1, -1.)
            pagos = np.where(m & np.isnan(pagos), p, pagos)   # una apuesta por partido como mucho
        filas.append((f'valor ≥{int(e*100)}%', *[zr(pagos[t]) for t in T]))
    for et, a, b, c in filas: print(f'   {nombre:44s} {et:10s} entreno {a[1]:+6.1f}% n{a[0]:6d} z{a[2]:+.2f} | elegir {b[1]:+6.1f}% n{b[0]:6d} z{b[2]:+.2f} | CIEGO {c[1]:+6.1f}% n{c[0]:6d} z{c[2]:+.2f}')
    ok = [x for x in filas if (x[1][2] > 1 or x[1][0] < 100) and x[2][2] > 1]
    if ok:
        et, a, b, c = max(ok, key=lambda x: x[2][2]); ap = c[1] > 0 and c[2] > 1.65
        print(('✅ APRUEBA ' if ap else '✗ falla a ciegas ') + f'{nombre} «{et}»: CIEGO {c[1]:+.1f}% (n {c[0]}, z {c[2]:+.2f})')
        if ap: APR.append((nombre, et, round(c[1], 1), c[0]))
# 1) instantánea temprana (la que publica football-data unos días antes): Bet365 frente a Pinnacle sin margen
prueba('1X2 temprano: Bet365 vs Pinnacle', ['PSH', 'PSD', 'PSA'], ['B365H', 'B365D', 'B365A'], 'HDA')
prueba('1X2 temprano: Bet365 vs Pinnacle, cuota ≤4', ['PSH', 'PSD', 'PSA'], ['B365H', 'B365D', 'B365A'], 'HDA', maxq=4)
prueba('Goles temprano: Bet365 vs Pinnacle', ['P>2.5', 'P<2.5'], ['B365>2.5', 'B365<2.5'], 'OU')
prueba('1X2 temprano: Bet365 vs exchange Betfair', ['BFEH', 'BFED', 'BFEA'], ['B365H', 'B365D', 'B365A'], 'HDA')
# 2) al cierre
prueba('1X2 cierre: Bet365 vs Pinnacle', ['PSCH', 'PSCD', 'PSCA'], ['B365CH', 'B365CD', 'B365CA'], 'HDA')
prueba('Goles cierre: Bet365 vs Pinnacle', ['PC>2.5', 'PC<2.5'], ['B365C>2.5', 'B365C<2.5'], 'OU')
# 3) la mejor cuota del mercado (lo que se cobraría eligiendo casa) frente a Pinnacle al cierre
prueba('1X2 cierre: máxima del mercado vs Pinnacle', ['PSCH', 'PSCD', 'PSCA'], ['MaxCH', 'MaxCD', 'MaxCA'], 'HDA')
# 4) temprano frente al cierre de Pinnacle (¿anticipa la casa blanda el movimiento?) — referencia, no apostable sin saber el cierre
print('APRUEBAN:', APR or 'ninguna')
