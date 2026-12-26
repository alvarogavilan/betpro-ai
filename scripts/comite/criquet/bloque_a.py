"""Bloque A: memoria en las líneas de carreras de Betfair (BBL/WBBL).  python3 -I bloque_a.py <lineas_raw.pkl> <t20.pkl> [--ciego regla,regla]"""
import sys, math, re, numpy as np, pandas as pd
D = pd.read_pickle(sys.argv[1]); T = pd.read_pickle(sys.argv[2])
b, l = 'BEST_BACK_PRICE_1_MIN_PRIOR', 'BEST_LAY_PRICE_1_MIN_PRIOR'
NOM = {4: 'FOUR', 6: 'SIX', 10: 'TEN', 15: 'FIFTEEN', 20: 'TWENTY'}
T = T[T.ev.isin(['Big Bash League', "Women's Big Bash League"]) & (T.fecha > '2020-09')]
n = lambda s: re.sub(r'\W|women|\(w\)', '', str(s).lower().replace(' w', ' '))
def casa(r):
    x = T[(T.ev.str.startswith('W') == (r.lg == 'WBBL')) & (T.f.sub(pd.Timestamp(r.fecha)).dt.days.between(-1, 1))]
    h, a = str(r.PATH).split('/')[-1].replace(' WBBL', '').replace(' (W)', '').replace(' Women', '').split(' v ')[:2]
    x = x[[{n(p.eq1), n(p.eq2)} == {n(h), n(a)} for p in x.itertuples()]]
    if len(x) > 1: x = x.assign(dd=(x.f - pd.Timestamp(r.fecha)).abs()).sort_values('dd')
    return x.id.iloc[0] if len(x) else None
E = D.drop_duplicates('EVENT_ID').copy(); E['id'] = [casa(r) for r in E.itertuples()]
print('eventos', len(E), 'emparejados', E.id.notna().sum()); print(E[E.id.isna()].groupby('s').size().to_dict())
D = D.merge(E[['EVENT_ID', 'id']], on='EVENT_ID').merge(T, on='id', suffixes=('', '_t'))
R = []
for k in (1, 2):
    for o, c in NOM.items():
        x = D[D.MARKET_NAME.str.match(rf'^{"1st" if k == 1 else "2nd"} Innings {o} Overs? Line$') & D[b].notna() & D[l].notna()].copy()
        x['hi'] = x[[b, l]].max(axis=1); x['lo'] = x[[b, l]].min(axis=1); x['res'] = x[('FIRST' if k == 1 else 'SECOND') + f'_INNINGS_{c}_OVER_RUNS']
        x = x[(x.hi - x.lo <= max(3, o * .25)) & (x.lo > o * 2) & x.res.notna()]
        x['mk'] = f'{k}E{o}'; x['bat'] = x.eq1 if k == 1 else x.eq2; x['bol'] = x.eq2 if k == 1 else x.eq1; R.append(x)
X = pd.concat(R).drop_duplicates(['id', 'mk']).sort_values('fecha'); X['mid'] = (X.hi + X.lo) / 2; X['d'] = X.res - X.mid
print(X.groupby('mk').agg(n=('d', 'size'), linea=('mid', 'mean'), real=('res', 'mean'), dif=('d', 'mean'), sd=('d', 'std'), horq=('hi', lambda z: (z - X.loc[z.index].lo).mean())).round(2))
X['fase'] = np.where(X.s <= 11, 'T', np.where(X.s <= 13, 'E', 'C')); X.to_pickle('/tmp/claude-0/s/121186258727/scratchpad/crq/lineas.pkl')
chk = (X[X.mk == '1E20'].res - X[X.mk == '1E20'].r1).abs(); print('marcador = cricsheet', (chk <= 1).mean().round(3))
K = 10
def memo(x, cats):
    """x ordenado por fecha; cats: columna -> lista de claves por fila. Devuelve la memoria encogida con días anteriores."""
    S = {}; out = []
    for fe, g in x.groupby('fecha', sort=True):
        for i, c in zip(g.index, g[cats]): out.append((i, np.mean([S.get(k, (0, 0))[0] / (S.get(k, (0, 0))[1] + K) for k in c]) if c else 0.))
        for v, c in zip(g.d, g[cats]):
            for k in c: a = S.get(k, (0, 0)); S[k] = (a[0] + v, a[1] + 1)
    return pd.Series(dict(out))
def est(r):
    m = len(r); 
    if m < 2: return m, np.nan, np.nan
    return m, r.mean(), r.mean() / (r.std(ddof=1) / math.sqrt(m)) if r.std() else np.nan
V = []; REG = {}
for mk in ['1E6', '1E10', '1E15', '1E20', '2E6', '2E20', '1E4', '2E4']:
    x = X[X.mk == mk].copy().reset_index(drop=True)
    if len(x) < 60: print(mk, 'solo', len(x)); continue
    x['c_estadio'] = [[v] for v in x.vk]; x['c_batea'] = [[v] for v in x.bat + x.lg]; x['c_lanza'] = [[v] for v in x.bol + x.lg]; x['c_arbitro'] = [[(u, 1) for u in v] for v in x.ump]
    x['c_descanso'] = [['0-3' if d <= 3 else '4-10' if d <= 10 else '>10'] for d in x.dult]
    ne = x.groupby(['s', 'lg', 'vk']).cumcount(); x['c_num'] = [['1' if q == 0 else '2-3' if q < 3 else '4+'] for q in ne]
    x['c_local'] = [['local' if str(h).lower()[:9] in str(e).lower() else 'visit'] for h, e in zip(x.HOME_TEAM, x.bat)]; x['c_liga'] = [[v] for v in x.lg]; x['c_mes'] = [[v[5:7]] for v in x.fecha]
    cs = [c for c in x if c.startswith('c_')]
    for c in cs: x['m' + c[1:]] = memo(x, c)
    x['m_suma'] = x.m_estadio + x.m_batea + x.m_lanza + x.m_arbitro
    for c in [z for z in x if z.startswith('m_')]:
        for u in (.01, .02):
            s = np.where(x[c] >= u * x.mid, 1, np.where(x[c] <= -u * x.mid, -1, 0)); y = x[s != 0]; sg = s[s != 0]
            ret = np.where(sg > 0, np.where(y.res > y.hi, .95, np.where(y.res == y.hi, 0, -1)), np.where(y.res < y.lo, .95, np.where(y.res == y.lo, 0, -1)))
            y = y.assign(ret=ret, sg=sg); nom = f'{mk} {c[2:]} {u}'; REG[nom] = y
            V.append([nom] + [q for f in 'TE' for q in est(y.ret[y.fase == f])])
V = pd.DataFrame(V, columns=['regla', 'nT', 'roiT', 'zT', 'nE', 'roiE', 'zE'])
V['pasa'] = (V.nT >= 30) & (V.nE >= 15) & (V.roiT > 0) & (V.roiE > 0) & (V.zT > 1) & (V.zE > 1)
print(len(V), 'variantes; pasan', V.pasa.sum()); print(V[(V.roiT > 0) & (V.roiE > 0)].sort_values('zE', ascending=False).round(3).to_string(index=False))
if '--ciego' in sys.argv:
    for r in V[V.pasa].regla:
        y = REG[r]; c = y[y.fase == 'C']; print('CIEGO', r, [round(v, 3) for v in est(c.ret)], c.groupby('s').ret.agg(['size', 'mean']).round(2).to_dict('index'))
