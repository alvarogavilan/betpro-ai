"""Examen independiente de B4 y D1-D4 en la NBA. Uso: python3 -I nba_vivo.py <un.pkl> <base.pkl> <dir t2> <h_n.pkl> <dir nba (km, kv_m_*, pmk, pmb)> [ciegoD]"""
import sys, os, io, contextlib, glob
A = os.path.dirname(os.path.abspath(__file__)); a = sys.argv[1:]
G = {'__name__': 'x', '__file__': A + '/nba_descanso.py'}
with contextlib.redirect_stdout(io.StringIO()): exec(compile(open(G['__file__']).read(), 'nba', 'exec'), G)
from motor import *; import pyarrow.dataset as ds; import motor; motor.RES.clear()
D0, B, F, tr0, q, e1 = G['D'], G['B'], G['F'], G['tr'], G['q'], G['e1']; todo = np.ones(len(D0), bool)
p0, b = cv(D0, todo, F, 'zt', 'temp', l=300.); lo, hi = np.quantile(p0, .2), np.quantile(p0, .8); mod = ridge(D0, F, 'zt', l=300.)[0]; sa, sb = D0.r_fta_rec[e1].std(), D0.r_fou_rec[e1].std(); tlo, thi = q(tr0, .2), q(tr0, .8); c3 = D0.tpm1[e1].sum() / D0.tpa1[e1].sum(); print('cortes: modelo %.2f / %.2f, trío %.2f / %.2f' % (lo, hi, tlo, thi))
ST = ['fga', 'fgm', 'tpa', 'tpm', 'fta', 'ftm', 'ore', 'dre', 'tov', 'pf', 'pts']; L = []
for y in (2025, 2026, 2027):
    z = np.load(f'{a[2]}/n{y}.npz'); X = z['X'][:, 24].sum(1); L.append(pd.DataFrame(X.astype(float), columns=[s + '1' for s in ST]).assign(id=z['ids'].astype(int), mk=z['M'][:, 24].sum(1), dif=np.abs(z['M'][:, 24, 0] - z['M'][:, 24, 1]), nj=z['n']))
D = pd.concat(L).drop_duplicates('id'); D = D.merge(B[['id', 'fecha', 'temp', 'to', 'sp', 'ph', 'pa', 'r_fta_rec', 'r_fou_rec']], on='id'); H = pd.read_pickle(a[3]).drop_duplicates('id').set_index('id'); D['t24'] = D.id.map({i: r.W[23] for i, r in H.iterrows()}); print('partidos', len(D), 'puntos de jugadas = marcador al descanso', (D.mk == D.pts1).mean().round(3)); D['pts1'] = D.mk
D['pos'] = D.fga1 - D.ore1 + D.tov1 + .44 * D.fta1; D['s3'] = 3 * (D.tpm1 - c3 * D.tpa1); D['s2'] = 2 * ((D.fgm1 - D.tpm1) - .49 * (D.fga1 - D.tpa1)); D['p1'] = D.pts1; D['amar'] = D.dif; D['ass'] = D.sp.abs(); D = D[D.t24.notna() & D.to.notna() & (D.nj > 150)].set_index('id')
# precios
N = a[4]; k = pd.read_parquet(N + '/km.parquet'); k = k[k.ticker.str.startswith('KXNBATOTAL-') & k.id.notna()]; k['id'] = k.id.astype(int); V = pd.concat([ds.dataset(f'{N}/{f}.parquet').to_table(filter=ds.field('tid').isin(k.tid.tolist())).to_pandas() for f in ('kv_m_hist', 'kv_m_rec')]).merge(k[['tid', 'id', 'floor_strike', 'y']], on='tid'); V['t0'] = V.id.map(D.t24); V = V[V.t0.notna()]; C = np.ceil((V.t0 + 60) / 60) * 60; V = V[(V.ts <= C) & (V.ts > C - 1800)].sort_values('ts').drop_duplicates('tid', keep='last'); print('Kalshi: partidos con foto', V.id.nunique())
def med(g):
    m = (g.b + g.a).values / 200; Ls = g.floor_strike.values; o = np.argsort(Ls); Ls, m = Ls[o], m[o]; i = np.flatnonzero((m[:-1] >= .5) & (m[1:] < .5))
    if len(i): i = i[0]; return Ls[i] + (m[i] - .5) / (m[i] - m[i + 1]) * (Ls[i + 1] - Ls[i])
    j = np.argmin(abs(m - .5)); return Ls[j] + (m[j] - .5) / .03 if abs(m[j] - .5) <= .12 else np.nan
R = []
for i, g in V.groupby('id'):
    g = g[g.b.notna() & g.a.notna() & (g.a < 99) & (g.b > 1)]; h = g[g.a - g.b <= 12]
    if not len(h): continue
    ml = med(h); s = g[g.a - g.b <= 5]; r = dict(id=i, ml=ml, f='K')
    if len(s):
        j = s.iloc[np.argmin(abs((s.a + s.b) / 2 - 50))]
        if abs((j.a + j.b) / 2 - 50) <= 15:
            for n, p, w in (('mas', j.a / 100, j.y), ('men', 1 - j.b / 100, 1 - j.y)): r[n] = w / (p + .07 * p * (1 - p)) - 1
            r['L'] = j.floor_strike; r['y'] = j.y
    R.append(r)
kk = {r['id'] for r in R}; m = pd.read_parquet(N + '/pmk.parquet'); m = m[(m.mt == 'totals') & ~m.gid.isin(kk) & m.gid.isin(D.index)]; import re
m['linea'] = m.q.astype(str).str.extract(r'(\d{3}(?:\.5)?)')[0].astype(float).fillna(pd.to_numeric(m.l, errors='coerce')); T = ds.dataset(N + '/pmb.parquet').to_table(filter=ds.field('mid').isin(m.id.tolist())).to_pandas().merge(m[['id', 'gid', 'linea', 'ra', 'a']].rename(columns={'id': 'm', 'l': 'x'}), left_on=['mid', 'gid'], right_on=['m', 'gid']); T['dt'] = T.t - T.gid.map(D.t24); T = T[(T.dt >= 60) & (T.dt <= 360) & T.linea.notna()]; print('Polymarket sin Kalshi: partidos con compras de total en la ventana', T.gid.nunique(), 'nombre del lado 0', m.a.value_counts().head(3).to_dict())
for i, g in T.groupby('gid'):   # l = 0 Over, 1 Under; compra real de ese lado
    g = g.sort_values('t'); pm = {}
    for x in g.itertuples(): pm.setdefault(x.linea, []).append(x.p if x.l == 0 else 1 - x.p)
    ls = sorted(pm); v = [np.median(pm[z]) for z in ls]; j = int(np.argmin(abs(np.array(v) - .5)))
    if abs(v[j] - .5) > .15: continue
    r = dict(id=i, ml=ls[j] + (v[j] - .5) / .03, f='P', L=ls[j]); s = g[g.linea == ls[j]]; y = s.ra.iloc[0]; r['y'] = y
    for l, n, w in ((0, 'mas', y), (1, 'men', 1 - y)):
        c = s[s.l == l]
        if len(c): p = c.p.iloc[0]; r[n] = w / (p + .01 + .05 * p * (1 - p)) - 1
    R.append(r)
P = pd.DataFrame(R).set_index('id'); D = D.join(P, how='inner'); D = D[D.ml.notna()]; D['l2'] = D.ml - D.p1; D['fin'] = D.ph + D.pa; D['z'] = D.fin - D.p1 - D.l2; x = D[D.y.notna()]; print('control: liquidación = marcador', ((x.fin > x.L) == (x.y == 1)).mean().round(4), '| partidos', len(D), D.groupby(['f', 'temp']).size().to_dict(), '| puntos − línea', D.z.mean().round(2), 'desv', D.z.std().round(1))
D['pm'] = mod(D); D['tr'] = D.r_fta_rec / sa + D.r_fou_rec / sb; f = lambda u: tx(est(u))
print('sin elegir: Más', f(D.mas), '| Menos', f(D.men)); s = (D.tr <= tlo) & (D.pm <= lo)
print('\nEXAMEN B4 trío bajo + modelo bajo → Menos:', f(D.men[s]), {t: f(g.men) for t, g in D[s].groupby('temp')}); w = -D.z[s]; print('   contra la línea media a 1,909:', f(paga(w)), 'a 1,83', f(paga(w, 1.83)))
print('informativo: modelo bajo solo', f(D.men[D.pm <= lo]), '| trío bajo solo', f(D.men[D.tr <= tlo]), '| espejo Más', f(D.mas[(D.tr >= thi) & (D.pm >= hi)]), '| modelo alto solo', f(D.mas[D.pm >= hi]))
o = D[D.tr.notna()]; M = np.c_[np.ones(len(o)), o.pm, o.tr]; co = np.linalg.lstsq(M, o.z, rcond=None)[0]; e = np.sqrt(((o.z - M @ co) ** 2).sum() / (len(o) - 3) * np.diag(np.linalg.inv(M.T @ M))); print('puntos − línea = %.2f + %.2f(±%.2f)·modelo + %.2f(±%.2f)·trío, n %d' % (co[0], co[1], e[1], co[2], e[2], len(o)))
D.to_pickle('/home/user/ag_datos/cruces/nba_vivo.pkl')
