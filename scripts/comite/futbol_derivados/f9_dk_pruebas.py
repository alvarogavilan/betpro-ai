"""Familia 8 (pruebas): a) calibración y grupos por mercado de DraftKings; b) córners: residuo previo de cada equipo frente a la línea, coherencia
total ↔ equipos ↔ hándicap, movimiento; c) goles: modelo desde 1X2+total; d) jugador: tarjeta y goleador (árbitro previo, tramo de cuota)."""
import sys, os, json, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import modelo as M; from base import medir, informe; from calibra_fd import derivados, logit, ajusta
D = sys.argv[1]; pd.set_option('display.width', 210); d = pd.read_pickle(D + '/dk.pkl'); m = pd.read_pickle(D + '/dkm.pkl').sort_values('ko'); j = pd.read_pickle(D + '/dkj.pkl'); d = d[d.i < 2]; sig = lambda z: 1 / (1 + np.exp(-z))
h = m[m[['oH', 'oX', 'oA', 'oO', 'oU']].notna().all(axis=1) & m.ou.mod(1).eq(.5)].copy(); print('con 1X2+total', len(h)); p = M.sin_margen(h[['oH', 'oX', 'oA']].values); o = M.sin_margen(h[['oO', 'oU']].values); h['pH'], h['pA'] = p[:, 0], p[:, 2]
lh, la, rho, err = M.ajustar(p[:, 0], p[:, 2], o[:, 0], h.ou.values); h['lt'], h['sup'], h['ok'] = lh + la, lh - la, err < .01; C = json.load(open(os.path.dirname(os.path.abspath(__file__)) + '/calib.json'))
P = {a: sig(C['ab'].get(a, [0, 1])[0] + C['ab'].get(a, [0, 1])[1] * logit(v)) for a, v in derivados(lh, la, rho, C['c1']).items()}; P = pd.DataFrame(P, index=h.ev.values)[h.ok.values]
d = d.merge(h[['ev', 'pH', 'pA', 'lt', 'sup']], on='ev', how='left'); d['fv'] = d[['pH', 'pA']].max(axis=1); F = []
G = {'todo': d.p > 0, 'fav>=.65': d.fv >= .65, 'igualado': d.fv < .42, 'total alto': d['lt'] > 3, 'total bajo': d['lt'] < 2.3, 'cuota<1,5': d.o < 1.5, '1,5-2,2': d.o.between(1.5, 2.2), '>2,2': d.o > 2.2, '5 grandes': d.lg.isin(['eng.1', 'esp.1', 'ita.1', 'ger.1', 'fra.1']), 'UEFA': d.lg.str.startswith('uefa.') , '2.ª y menores': d.lg.str.contains(r'\.[2345]$'), 'copas': d.lg.str.contains('cup|copa|fa$|pokal|coupe|coppa|libert|sudam'), 'femenino': d.lg.isin(['eng.w.1', 'usa.nwsl', 'uefa.wchampions']), 'selecciones': d.lg.isin(['fifa.world', 'uefa.nations', 'fifa.friendly']), 'América': d.lg.str.startswith(('bra', 'arg', 'mex', 'usa', 'col', 'chi', 'conm', 'conc'))}
d['ff'] = np.where(d['eq'].isin(['L', 'V']), np.where((d['eq'] == 'L') == (d.pH >= d.pA), 'fav', 'nofav'), d['eq'])
for n, c in G.items():
    for (k, i, e_, w), g in d[c].groupby(['k', 'i', 'ff', 'w']): F.append(dict(grp=n, k=k, i=i, eq=e_, w=w, **medir(g)))
r1 = informe(F, 'F8a DraftKings calibración y grupos'); print(r1[r1.pasa].round(3).to_string())
# b) córners
c = d[(d.k.isin(['corn', 'eqc', 'corn_h']))]; W = {}
def mu(l, p):   # media implícita ≈ línea + corrección normal
    from statistics import NormalDist
    return l + np.array([NormalDist().inv_cdf(min(max(x, .02), .98)) for x in p])
for w in ('cierre', 'apert'):
    t = c[(c.w == w) & c.k.isin(['corn', 'eqc'])]; a = t[t.i == 0].drop_duplicates(['ev', 'k', 'eq']).merge(t[t.i == 1].drop_duplicates(['ev', 'k', 'eq'])[['ev', 'k', 'eq', 'tg', 'o']], on=['ev', 'k', 'eq', 'tg'], suffixes=('', '_u'))
    a['pp'] = (1 / a.o) / (1 / a.o + 1 / a.o_u); sd = np.where(a.k == 'corn', 3.35, 2.5); a['mu'] = a.tg + sd * (mu(0, a.pp)); a['c'] = a.k.where(a.k == 'corn', 'c' + a['eq']); W[w] = a.pivot(index='ev', columns='c', values='mu')
x = m.set_index('ev').join(W['cierre']).join(W['apert'], rsuffix='_ap').join(h.set_index('ev')[['sup', 'lt']]); x['tc'] = x.hc + x.ac; S = {}; LG = {}; Z = []
for r in x.itertuples():      # residuo previo de cada equipo (a favor / en contra) frente a la línea de la casa, y de la liga
    a, b = S.get(r.L, (0, 0, 0, 0)), S.get(r.V, (0, 0, 0, 0)); Z.append((a[0], a[1], b[0], b[1], LG.get(r.lg, 0), min(a[2], b[2]), a[3], b[3]))
    if r.cL == r.cL and r.cV == r.cV and r.hc == r.hc:
        e1, e2 = r.hc - r.cL, r.ac - r.cV; q = .12; S[r.L] = (a[0] + q * (e1 - a[0]), a[1] + q * (e2 - a[1]), a[2] + 1, a[3]); S[r.V] = (b[0] + q * (e2 - b[0]), b[1] + q * (e1 - b[1]), b[2] + 1, b[3]); LG[r.lg] = LG.get(r.lg, 0) + .02 * (e1 + e2 - LG.get(r.lg, 0))
x[['hf', 'hcn', 'af', 'acn', 'lgr', 'np', '_', '__']] = Z; x['asup'] = x['sup'].abs(); x['inc'] = x.cL + x.cV - x.corn; x['mov'] = x.corn - x.corn_ap
X = lambda q, cs: np.column_stack([np.ones(len(q))] + [q[k_].fillna(0) for k_ in cs]); q = x[x.corn.notna() & x.tc.notna()]; tr = (q.f == 'E').values
CT = ['hf', 'hcn', 'af', 'acn', 'lgr', 'asup', 'lt', 'inc', 'mov']; y = (q.tc - q.corn).values
for k_ in CT: print(f"  córners total-línea ~ {k_}: r ENTRENO {np.corrcoef(q[k_].fillna(0)[tr], y[tr])[0, 1]:+.3f} ELEGIR {np.corrcoef(q[k_].fillna(0)[(q.f == 'L')], y[(q.f == 'L').values])[0, 1]:+.3f}", end=';')
def cresta(A, y, l): R = np.eye(A.shape[1]) * l; R[0, 0] = 0; return np.linalg.solve(A.T @ A + R, A.T @ y)
b = cresta(X(q, CT), y, 0)if 0 else cresta(X(q, CT)[tr], y[tr], 100); print('\n coef', b.round(3)); pred = pd.Series(X(q, CT) @ b, index=q.index)
u = d[(d.k == 'corn')].copy(); u['z'] = u.ev.map(pred) * np.where(u.i == 0, 1, -1); F = []
for w in ('cierre', 'apert'):
    for th in (0, .2, .4, .6, .8, 1.): 
        for i in (0, 1, 2): F.append(dict(k='total', w=w, i=i, u=th, **medir(u[(u.w == w) & (u.z > th) & ((u.i == i) | (i == 2))])))
for nm, col, eqs in (('local', ['hf', 'acn'], 'L'), ('visit', ['af', 'hcn'], 'V')):
    s = q[col[0]] + q[col[1]]; e = d[(d.k == 'eqc') & (d['eq'] == eqs)].copy(); e['z'] = e.ev.map(s) * np.where(e.i == 0, 1, -1)
    for w in ('cierre', 'apert'):
        for th in (.3, .6, 1, 1.5):
            for sg in (1, -1): F.append(dict(k='equipo ' + nm, w=w, i=sg, u=th, **medir(e[(e.w == w) & (sg * e.z > th)])))
hd = d[(d.k == 'corn_h') & (d.w == 'cierre')].copy(); hd['z'] = (hd.ev.map(q.cL - q.cV) * np.where(hd['eq'] == 'L', 1, -1) + hd.tg)
for th in (.25, .5, .75, 1): F.append(dict(k='hándicap incoherente', w='cierre', i=2, u=th, **medir(hd[hd.z > th])))
for nm, col in (('incoherencia total-equipos', 'inc'), ('movimiento', 'mov')):
    e = u[u.w == 'cierre'].copy(); e['z'] = e.ev.map(q[col]) * np.where(e.i == 0, 1, -1)
    for th in (.2, .4, .7):
        for sg in (1, -1): F.append(dict(k=nm, w='cierre', i=sg, u=th, **medir(e[sg * e.z > th])))
r2 = informe(F, 'F8b córners'); print(r2[r2.pasa].round(3).to_string()); print(r2[(r2.k == 'total') & (r2.i == 2)].drop(columns=['nC', 'roiC', 'zC', 'aprueba']).round(3).to_string())
# c) goles
def clave(r):
    k, t, e = r.k, f'{r.tg:g}', r.eq
    if k == 'eqg': return ('ho' if e == 'L' else 'ao') + t
    if k == 'h1eq': return ('h1ho' if e == 'L' else 'h1ao') + t
    if k == 'h1o': return 'h1o' + t
    if k in ('btts', 'h1btts', 'h2btts'): return k
    if k in ('marca1', 'marca2'): return 'h' + k[-1] + ('ho0.5' if e == 'L' else 'ao0.5')
    if k == 'cero': return 'ao0.5' if e == 'L' else 'ho0.5'
    if k in ('h11x2', 'h21x2'): return k[:2] + {'L': '1', 'V': '2', 'X': 'X'}[e]
    if k == 'primero': return 'fg' + {'L': '1', 'V': '2', 'X': 'X'}[e]
g = d[~d.k.isin(['corn', 'eqc', 'corn_h', 'corn_1', 'impar']) & d.ev.isin(P.index)].copy(); g['c'] = [clave(r) for r in g[['k', 'tg', 'eq']].itertuples()]; g = g[g.c.isin(P.columns)]
v = P.values[P.index.get_indexer(g.ev), P.columns.get_indexer(g.c)]; inv = (g.k == 'cero') ^ (g.i == 1); g['pm'] = np.where(inv, 1 - v, v); g['e'] = g.pm * g.o - 1; F = []
print('goles: modelo', g.pm.mean().round(3), 'real', g.gana.mean().round(3))
for k_, gk in [('TODOS', g)] + list(g.groupby('k')):
    for w in ('cierre', 'apert'):
        for th in (0, .03, .06, .1): F.append(dict(k=k_, w=w, u=th, **medir(gk[(gk.w == w) & (gk.e > th)])))
r3 = informe(F, 'F8c goles vs modelo'); print(r3[r3.pasa].round(3).to_string()); print(r3[r3.k == 'TODOS'].drop(columns=['nC', 'roiC', 'zC', 'aprueba']).round(3).to_string())
# d) jugador
j = j.sort_values('ko'); mm = m.set_index('ev'); j['ref'] = j.ev.map(mm.ref); nt = j[j.k == 'To Receive a Card'].groupby('ev').agg(n=('gana', 'sum'), e=('p', 'sum'), ko=('ko', 'first'), ref=('ref', 'first')).sort_values('ko'); nt['res'] = nt.n - nt.e * nt.n.sum() / nt.e.sum()
nt['rp'] = nt.groupby('ref').res.transform(lambda s: s.shift().expanding().mean()); nt['rn'] = nt.groupby('ref').cumcount(); j['rp'] = j.ev.map(nt.rp.where(nt.rn >= 4)); j['tr'] = pd.cut(j.o, [1, 3, 5, 8, 15, 1000]).astype(str); F = []
print('árbitro (>=4 previos): r residuo previo → actual', nt[(nt.rn >= 4)][['rp', 'res']].corr().iloc[0, 1].round(3), 'n', (nt.rn >= 4).sum())
for k_, gk in j.groupby('k'):
    for t_, h_ in [('*', gk)] + list(gk.groupby('tr')):
        F.append(dict(k=k_, tr=t_, ref='', **medir(h_)))
        if k_[0:2] == 'To':
            for th in (.3, .6, 1.): F.append(dict(k=k_, tr=t_, ref=f'>{th}', **medir(h_[h_.rp > th])))
r4 = informe(F, 'F8d jugador'); print(r4[r4.ref == ''].drop(columns=['nC', 'roiC', 'zC', 'aprueba', 'pasa']).round(3).to_string())
for n, r in zip('abcd', (r1, r2, r3, r4)): r.to_csv(f'{D}/F8{n}.csv', index=False)
