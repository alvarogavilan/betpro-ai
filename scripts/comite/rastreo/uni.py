"""Ideas 5, 6, 8 y 9 (NCAAB masculino). Uso: uni.py <ncaab.pkl> <caja_uni.pkl>"""
import sys, os; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__))]
from comun import *; from itertools import combinations
D = pd.read_pickle(sys.argv[1]); D['id'] = D.id.astype(int); D = D.merge(pd.read_pickle(sys.argv[2]), on='id', how='left'); D['fecha'] = pd.to_datetime(D.fecha); D = D.sort_values(['fecha', 't', 'id']).reset_index(drop=True)
D['pts'] = D.ph + D.pa; val = D.to.between(90, 220) & (D.pts >= 70); n = len(D); d = (D.fecha - pd.Timestamp('2000-01-01')).dt.days.values
q = lambda c: D[c].where(D[c].between(1.6, 2.3), 1.909); x = D.pts - D.to
D['uM'] = np.where(~val, np.nan, np.where(x < 0, q('qu') - 1, np.where(x > 0, -1., 0))); D['uO'] = np.where(~val, np.nan, np.where(x > 0, q('qo') - 1, np.where(x < 0, -1., 0)))
D['z'] = x.clip(-45, 45).where(val); D['f'] = np.where(D.temp <= 2015, 1, np.where(D.temp <= 2019, 2, 3)); print('partidos con línea', int(val.sum()), D[val].groupby('f').size().to_dict(), 'conf', D.conf.mean().round(2), 'trío', D.ref.map(lambda r: isinstance(r, tuple) and len(r) == 3).mean().round(2))
# 5: familiaridad
H, P, E = {}, {}, {}; par, eqp = np.full(n, np.nan), np.full(n, np.nan); mnp = np.full(n, np.nan); i = 0
rec = lambda L, t: sum(t - y <= 730 for y in L)
while i < n:
    j = i
    while j < n and d[j] == d[i]: j += 1
    R3 = {k: D.at[k, 'ref'] for k in range(i, j)}
    for k, r in R3.items():
        if isinstance(r, tuple) and len(r) == 3 and all(len(H.get(a, ())) >= 15 for a in r):
            c = [rec(P.get(b, ()), d[i]) for b in combinations(r, 2)]; mnp[k] = max(c); par[k] = min(c); eqp[k] = sum(rec(E.get((a, t), ()), d[i]) for a in r for t in (D.at[k, 'h'], D.at[k, 'a']))
    for k, r in R3.items():
        if isinstance(r, tuple) and len(r) == 3:
            for a in r: H.setdefault(a, []).append(d[i]); [E.setdefault((a, t), []).append(d[i]) for t in (D.at[k, 'h'], D.at[k, 'a'])]
            for b in combinations(r, 2): P.setdefault(b, []).append(d[i])
    i = j
D['mnp'], D['par'], D['eqp'] = mnp, par, eqp; t9 = np.nanquantile(par[(D.f == 1) & val], .9); print('corte parejas', t9, 'ninguna pareja', (mnp == 0).sum(), 'ajeno', (eqp == 0).sum())
lados(5, 'ninguna pareja del trío ha pitado junta en 2 años', D.mnp == 0, D, TOT); lados(5, f'las tres parejas ≥ {t9:.0f} partidos juntos', D.par >= max(t9, 1), D, TOT); lados(5, 'trío ajeno a los dos equipos', D.eqp == 0, D, TOT)
# 6: conferencia = componente conexa de partidos de conferencia de la temporada (calendario)
con = np.full(n, None, object)
for y, g in D[D.conf.astype(bool) & (D.tipo == 2)].groupby('temp'):
    pa = {}
    def raiz(a):
        while pa.setdefault(a, a) != a: a = pa[a]
        return a
    w = g.groupby([g[['h', 'a']].min(axis=1), g[['h', 'a']].max(axis=1)]).size()
    for a, b in w.index: pa[raiz(a)] = raiz(b)
    for k in g.index: con[k] = f'{y}|{raiz(g.at[k, "h"])}'
ns = pd.Series(con).dropna().str[:4].groupby(pd.Series(con).dropna()).size(); print('conferencias por temporada', pd.Series([c for c in ns.index]).str[:4].value_counts().sort_index().to_dict())
S = {}; lb = np.full(n, np.nan); ft = (D.fth + D.fta_).values; i = 0        # tiros libres del partido − media previa de los dos (temporada)
while i < n:
    j = i
    while j < n and d[j] == d[i]: j += 1
    for k in range(i, j):
        a, b = S.get((D.at[k, 'temp'], D.at[k, 'h'])), S.get((D.at[k, 'temp'], D.at[k, 'a']))
        if a and b and a[1] >= 5 and b[1] >= 5: lb[k] = ft[k] - (a[0] / a[1] + b[0] / b[1]) / 2
    for k in range(i, j):
        if ft[k] == ft[k]:
            for t in ('h', 'a'): e = S.setdefault((D.at[k, 'temp'], D.at[k, t]), [0., 0]); e[0] += ft[k]; e[1] += 1
    i = j
for nom, zz in (('puntos − línea', D.z.values), ('tiros libres − lo esperado', lb)):
    for K in (10, 40):
        m = memo(con, np.clip(zz, -45, 45), d, K); b = (D.f == 1) & val & ~np.isnan(m); lo, hi = np.quantile(m[b], [.1, .9])
        prueba(6, f'conferencia, {nom}, K {K}, 10 % bajo → Menos', m <= lo, D.uM, D.f, D.temp); prueba(6, f'conferencia, {nom}, K {K}, 10 % alto → Más', m >= hi, D.uO, D.f, D.temp)
# 8
T = D[val].groupby('temp').to.quantile([1/3, 2/3]).unstack().shift(1); a, b = D.temp.map(T[1/3]), D.temp.map(T[2/3]); s = D.sp.abs()
for nh, mh in (('|h| ≤ 3', s <= 3), ('|h| 3,5-9,5', s.between(3.5, 9.5)), ('|h| ≥ 15', s >= 15)):
    for nt, mt in (('total bajo', D.to <= a), ('total medio', (D.to > a) & (D.to < b)), ('total alto', D.to >= b)): lados(8, f'{nh}, {nt}', mh & mt, D, TOT)
# 9
E_ = D[~D.neu.astype(bool) & D.est.notna()].groupby('sede').est.agg(lambda v: v.mode().iloc[0]); es = D.est.fillna(D.sede.map(E_)); t = pd.to_datetime(D.t, utc=True); hl = pd.Series(np.nan, D.index)
for z_ in set(HUSO.values()): k = es.map(HUSO) == z_; w = t[k].dt.tz_convert(z_); hl[k] = w.dt.hour + w.dt.minute / 60
D['hl'] = hl; dw = D.fecha.dt.dayofweek; print('hora local', hl.notna().mean().round(3)); fes = D.fecha.dt.strftime('%m%d').isin(['1224', '1225', '1226', '1227', '1228', '1229', '1230', '1231', '0101', '0102'])
lados(9, 'laborable antes de las 13 h en casa (no Navidad)', (dw < 5) & (hl >= 9) & (hl < 13) & ~D.neu.astype(bool) & (D.tipo == 2) & ~fes, D, TOT); lados(9, 'salida ≥ 21 h locales', hl >= 21, D, TOT)
cam = {}
for y in range(2007, 2028): p = pd.Timestamp(y, 3, 1); p += pd.Timedelta(days=(6 - p.dayofweek) % 7 + 7); cam[p] = 1; cam[p + pd.Timedelta(days=1)] = 1
lados(9, 'domingo o lunes del cambio de hora', D.fecha.isin(list(cam)), D, TOT); D[['id', 'mnp', 'par', 'eqp', 'hl']].to_pickle(sys.argv[2] + '.ras'); fin('NCAAB')
