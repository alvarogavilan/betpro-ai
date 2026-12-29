import glob, numpy as np, pandas as pd
def carga(base, cal):
    D = pd.read_pickle(base); S = pd.concat([pd.read_csv(f, low_memory=False) for f in glob.glob(cal + '/s20*.csv')])
    e = pd.concat([S[['season', 'home_id', 'home_division']].set_axis(['y', 'id', 'd'], axis=1), S[['season', 'away_id', 'away_division']].set_axis(['y', 'id', 'd'], axis=1)]).dropna()
    m = e.drop_duplicates(['y', 'id']).assign(id=lambda x: x.id.astype(float).astype(int).astype(str), y=lambda x: x.y.astype(int)); m = {(y, i): d for y, i, d in m.values}
    dv = lambda y, i: m.get((y, i)) or m.get((y - 1, i))
    D['dh'] = [dv(y, i) for y, i in zip(D.temp, D.h)]; D['da'] = [dv(y, i) for y, i in zip(D.temp, D.a)]
    D['dia'] = ((D.t - pd.Timedelta(hours=9)).dt.tz_localize(None) - pd.Timestamp('2000-01-01')).dt.days   # día de EE. UU.
    D['z'] = (D.pts - D.tot).clip(-40, 40); D['mar'] = D.ph - D.pa; D['zh'] = (D.mar + D.hl).clip(-40, 40)
    g = lambda x: np.where(x.isna(), np.nan, np.where(x > 0, .909, np.where(x < 0, -1., 0.)))
    D['uM'], D['uO'], D['uL'], D['uV'] = g(D.tot - D.pts), g(D.pts - D.tot), g(D.mar + D.hl), g(-D.mar - D.hl)
    D['f'] = np.where(D.temp <= 2015, 1, np.where(D.temp <= 2019, 2, 3)); D['fc'] = np.where(D.temp <= 2023, 1, np.where(D.temp <= 2024, 2, 3))
    D['fbs'] = (D.dh == 'fbs') & (D.da == 'fbs'); D['fcs'] = (D.dh == 'fcs') & (D.da == 'fcs'); D['mix'] = (D.dh == 'fbs') & (D.da == 'fcs')
    return D
def inf(u):
    u = u.dropna(); n = len(u)
    if n < 2 or u.std() == 0: return n, np.nan, np.nan, 0.
    return n, 100 * (u > 0).sum() / max(1, (u != 0).sum()), 100 * u.mean(), u.mean() / (u.std() / n ** .5)
tx = lambda r: f'n {r[0]:4d} {r[1]:5.1f}% {r[2]:+6.1f}% z {r[3]:+.2f}'
def memo(dia, k, z, vm, K):
    """media encogida de z en la misma categoría usando solo días anteriores"""
    H = {}; n = len(dia); o = np.full(n, np.nan); i = 0
    while i < n:
        j = i
        while j < n and dia[j] == dia[i]: j += 1
        for r in range(i, j):
            if isinstance(k[r], str) and k[r] in H: S, N, d = H[k[r]]; w = .5 ** ((dia[i] - d) / vm); o[r] = S * w / (N * w + K)
        for r in range(i, j):
            if isinstance(k[r], str) and z[r] == z[r]: S, N, d = H.get(k[r], (0, 0, dia[i])); w = .5 ** ((dia[i] - d) / vm); H[k[r]] = (S * w + z[r], N * w + 1, dia[i])
        i = j
    return o
