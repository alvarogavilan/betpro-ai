# Réplicas de ideas de proyectos abiertos sobre football-data (S/fd). Uso: python3 -I futbol_replicas.py S/fd
import glob, os, math, sys, numpy as np, pandas as pd, warnings; warnings.filterwarnings('ignore')
L = []
for f in sorted(glob.glob(os.path.join(sys.argv[1], '*.csv'))):
    try: d = pd.read_csv(f, encoding='latin-1', on_bad_lines='skip')
    except Exception: continue
    d['div'] = os.path.basename(f).split('_')[0]; L.append(d)
X = pd.concat(L, ignore_index=True).dropna(subset=['HomeTeam', 'FTHG', 'FTAG'])
X['fe'] = pd.to_datetime(X.Date, dayfirst=True, errors='coerce'); X = X.dropna(subset=['fe']).sort_values('fe').reset_index(drop=True)
X['y'] = X.fe.dt.year + (X.fe.dt.month >= 7)   # temporada (año de fin)
def n(c): return pd.to_numeric(X[c], errors='coerce') if c in X else pd.Series(np.nan, index=X.index)
def co(*cs):
    s = pd.Series(np.nan, index=X.index)
    for c in cs: s = s.fillna(n(c))
    return s
res = {'H': (X.FTHG > X.FTAG).values, 'D': (X.FTHG == X.FTAG).values, 'A': (X.FTHG < X.FTAG).values}
B = {k: n('B365' + k).values for k in 'HDA'}; BC = {k: n('B365C' + k).values for k in 'HDA'}
AVG = {k: co('Avg' + k, 'BbAv' + k).values for k in 'HDA'}
def zr(x):
    x = x[~np.isnan(x)]; k = len(x)
    if k < 30: return k, float('nan'), 0.
    return k, 100 * x.mean(), x.mean() / x.std(ddof=1) * math.sqrt(k)
T_LARGO = [(X.y <= 2016).values, X.y.between(2017, 2020).values, (X.y >= 2021).values]
T_CIERRE = [X.y.between(2020, 2021).values, X.y.between(2022, 2023).values, (X.y >= 2024).values]
NV = 0; APR = []; FILAS = []
def informe(nombre, variantes, T):
    global NV
    filas = []
    for et, pagos in variantes:
        NV += 1; r = [zr(pagos[t]) for t in T]; filas.append((et, *r))
        a, b, c = r
        print(f'  {nombre:34s} {et:22s} TRAIN {a[1]:+6.1f}% n{a[0]:6d} z{a[2]:+.2f} | CHOOSE {b[1]:+6.1f}% n{b[0]:6d} z{b[2]:+.2f} | BLIND {c[1]:+6.1f}% n{c[0]:6d} z{c[2]:+.2f}')
    ok = [x for x in filas if x[1][2] > 1 and x[2][2] > 1]
    if ok:
        et, a, b, c = max(ok, key=lambda x: x[2][2]); ap = c[1] > 0 and c[2] > 1.65 and c[0] >= 80
        print(('  ✅ APRUEBA ' if ap else '  ✗ falla en BLIND ') + f'{nombre} «{et}»: BLIND {c[1]:+.1f}% n {c[0]} z {c[2]:+.2f}')
        FILAS.append((nombre, et, a, b, c, ap))
        if ap: APR.append((nombre, et))
    else:
        best = max(filas, key=lambda x: x[1][2] + x[2][2]); FILAS.append((nombre, best[0] + ' (mejor; no pasa)', *best[1:], False))
def pago(m, k, Q):
    return np.where(m, np.where(res[k], Q[k] - 1, -1.), np.nan)
def una(*ps):
    out = np.full(len(X), np.nan)
    for p in ps: out = np.where(np.isnan(out), p, out)
    return out
print('partidos', len(X))
# R1 Kaunitz et al. 2017: apostar si cuota Bet365 > 1/(p_media - alfa), p_media = 1/cuota media del mercado
V = []
for a in (0.0, 0.01, 0.02, 0.03, 0.05):
    ps = [pago((B[k] > 1 / (1 / AVG[k] - a)) & (1 / AVG[k] - a > 0) & (B[k] < 15), k, B) for k in 'HDA']
    V.append((f'alfa {a:.2f}', una(*ps)))
informe('R1 Kaunitz (B365 vs media)', V, T_LARGO)
V = []
for a in (0.0, 0.01, 0.02, 0.03):
    ps = [pago((BC[k] > 1 / (1 / n('AvgC' + k).values - a)) & (BC[k] < 15), k, BC) for k in 'HDA']
    V.append((f'cierre alfa {a:.2f}', una(*ps)))
informe('R1b Kaunitz al cierre', V, T_CIERRE)
# R2 «steam» (Nudelman): movimiento apertura→cierre de la media del mercado; apostar Bet365 al cierre
V = []
pO = {k: 1 / n('Avg' + k).values for k in 'HDA'}; pC = {k: 1 / n('AvgC' + k).values for k in 'HDA'}
for th in (0.02, 0.04, 0.06):
    for k in 'HA':
        d = pC[k] - pO[k]
        V.append((f'sigue {k} Δp≥{th}', pago(d >= th, k, BC)))
        V.append((f'contra: {k} Δp≤-{th}', pago(d <= -th, k, BC)))
informe('R2 steam apertura→cierre', V, T_CIERRE)
# R3 sesgo favorito-longshot (Masaoutis): favoritos claros en Bet365
V = []
for lo, hi in ((1.0, 1.25), (1.25, 1.5), (1.5, 1.8)):
    ps = [pago((B[k] >= lo) & (B[k] < hi), k, B) for k in 'HA']
    V.append((f'favorito {lo}-{hi}', una(*ps)))
for lo in (6, 9, 13):
    V.append((f'longshot ≥{lo}', una(*[pago(B[k] >= lo, k, B) for k in 'HA'])))
informe('R3 favorito-longshot', V, T_LARGO)
# R4 equipos «empatadores» (Bakidiskostas): tasa de empate de ambos en sus 20 partidos previos
dr = {}
hist = {}
td = np.full((len(X), 2), np.nan)
for i, (dv, h, a, r) in enumerate(zip(X['div'], X.HomeTeam, X.AwayTeam, res['D'])):
    for j, t in enumerate((h, a)):
        l = hist.get((dv, t), [])
        if len(l) >= 12: td[i, j] = np.mean(l[-20:])
    for t in (h, a): hist.setdefault((dv, t), []).append(float(r))
V = []
for th in (0.30, 0.35, 0.40):
    V.append((f'ambos ≥{th}', pago((td[:, 0] >= th) & (td[:, 1] >= th), 'D', B)))
    V.append((f'media ≥{th} y B365D≥3.2', pago(((td[:, 0] + td[:, 1]) / 2 >= th) & (B['D'] >= 3.2), 'D', B)))
informe('R4 empatadores', V, T_LARGO)
# R5 pi-ratings (Constantinou, Soccer Prediction Challenge 2017) + cuotas de mercado
lam, gam = 0.035, 0.7; R = {}
gd_exp = np.zeros(len(X))
f = lambda r: np.sign(r) * (10 ** (abs(r) / 3) - 1)
for i, (dv, h, a, hg, ag) in enumerate(zip(X['div'], X.HomeTeam, X.AwayTeam, X.FTHG, X.FTAG)):
    rh = R.setdefault((dv, h), [0., 0.]); ra = R.setdefault((dv, a), [0., 0.])
    eh, ea = f(rh[0]), f(ra[1]); ge = eh - ea; gd_exp[i] = ge
    e = (hg - ag) - ge; ps = np.sign(e) * 3 * math.log10(1 + abs(e))
    dh = ps * lam; rh[0] += dh; rh[1] += dh * gam
    da = -ps * lam; ra[1] += da; ra[0] += da * gam
# ajuste logístico sólo con TRAIN: logit(resultado) ~ logit(p_mercado) + gd_pi
pm = {k: 1 / AVG[k] for k in 'HDA'}; s = pm['H'] + pm['D'] + pm['A']
from numpy.linalg import lstsq
def fitlog(Xm, yv, it=30):
    w = np.zeros(Xm.shape[1])
    for _ in range(it):
        p = 1 / (1 + np.exp(-Xm @ w)); W = p * (1 - p); g = Xm.T @ (yv - p); Hs = (Xm * W[:, None]).T @ Xm
        w += np.linalg.solve(Hs + 1e-6 * np.eye(len(w)), g)
    return w
warm = X.groupby('div').fe.transform(lambda z: z.min() + pd.Timedelta(days=730)).values
V = []
pmod = {}
for k, sg in (('H', 1), ('A', -1)):
    p = pm[k] / s; lg = np.log(p / (1 - p))
    Xm = np.column_stack([np.ones(len(X)), lg, sg * gd_exp])
    ok = T_LARGO[0] & ~np.isnan(lg) & (X.fe.values > warm)
    w = fitlog(Xm[ok], res[k][ok].astype(float)); print('  pi-ratings coef', k, np.round(w, 3))
    pmod[k] = 1 / (1 + np.exp(-Xm @ w))
valid = X.fe.values > warm
for e in (0.03, 0.06, 0.10):
    ps = [pago(valid & (pmod[k] * B[k] - 1 >= e) & (B[k] < 8), k, B) for k in 'HA']
    V.append((f'EV pi ≥{e}', una(*ps)))
informe('R5 pi-ratings + mercado', V, T_LARGO)
print('\nVARIANTES', NV, '· APRUEBAN', APR or 'ninguna')
import json; json.dump([(a, b, c, d, e, f) for a, b, c, d, e, f in FILAS], open(os.environ.get('OUT', '/dev/null'), 'w'), default=float)
