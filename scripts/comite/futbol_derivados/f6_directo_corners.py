"""Familia 6: córners y goles por equipo EN DIRECTO según quién necesita gol. Estado en el minuto T (desde el saque previsto) por la última operación
del 1X2 anterior a T; se copia la PRIMERA compra real en [T, T+8 min]. Coste p + 0,01 + comisión."""
import sys, os, glob, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from base import *; import base
D = sys.argv[1]; pd.set_option('display.width', 200)
m = pd.read_pickle(D + '/mk.pkl').drop(columns=['v', 'g']); ev = pd.read_pickle(D + '/ev.pkl').drop_duplicates('ev')
m = m[m.mt.isin(['moneyline', 'total_corners', 'soccer_team_total_corners', 'soccer_second_half_total_corners', 'soccer_team_totals', 'soccer_second_half_result', 'soccer_second_half_team_totals']) & (m.fin - m.gi > 9000) & (m.gi > 1767225600)].merge(ev[['ev', 't', 'serie']], on='ev')
m['base'] = m.t.str.split(' - ').str[0]; m['par'] = m.base + '|' + (m.gi // 86400).astype(str); m['nulo'] = m.r0.between(.02, .98); e = m.base.str.split(r' vs\.? ', regex=True); m['a_'], m['b_'] = e.str[0], e.str[1]
q = m.q.astype(str); emp = m.q.str.contains('draw|Neither', case=False)
pr = pd.read_pickle(D + '/precios.pkl'); pr = pr[pr.l == 0].sort_values('d').drop_duplicates('m').set_index('m').p
ml = m[(m.mt == 'moneyline') & ~emp].copy(); ml['eq1'] = [x.replace('Will ', '').startswith(str(a)) for x, a in zip(ml.q.astype(str), ml.a_)]; ml['p0'] = ml.m.map(pr)
f = ml.sort_values('p0', ascending=False).dropna(subset=['p0']).drop_duplicates('par').set_index('par')[['m', 'p0', 'eq1']]
o = []
for z in sorted(glob.glob(D + '/ops2/*.gz')):
    try: x = pd.read_csv(z, sep='\t', header=None, names=['m', 't', 'l', 'o', 'p', 'a'], dtype={'m': 'int64', 't': 'int32', 'l': 'int8', 'o': 'category', 'p': 'float32', 'a': 'float32'})
    except pd.errors.EmptyDataError: continue
    o.append(x)
o = pd.concat(o, ignore_index=True); v = (o.o == 'S').values; o['l'] = np.where(v, 1 - o.l, o.l).astype('int8'); o['p'] = np.where(v, 1 - o.p, o.p).astype('float32'); o = o.sort_values('t', kind='stable')
fo = o[o.m.isin(f.m)].copy(); fo['p'] = np.where(fo.l == 1, 1 - fo.p, fo.p); de = m[~m.nulo & (m.mt != 'moneyline')].set_index('m'); o = o[o.m.isin(de.index) & (o.a * o.p >= 1)]
print('operaciones en directo de derivados', len(o)); F = []; m2p = dict(zip(f.m, f.index))
for T in (20, 35, 50, 66, 75, 85, 95, 105):
    st = fo[(fo.t < T * 60) & (fo.t > T * 60 - 900)].drop_duplicates('m', keep='last'); st = pd.Series(st.p.values, index=st.m.map(m2p))
    g = o[(o.t >= T * 60) & (o.t < T * 60 + 480)].drop_duplicates(['m', 'l']).merge(de.drop(columns=['a', 'b']), left_on='m', right_index=True); g['live'] = g.par.map(st); g['p0'] = g.par.map(f.p0); g['f1'] = g.par.map(f.eq1); g = g[g.live.notna() & g.p0.notna()]
    if not len(g): continue
    g['gana'] = np.where(g.l == 0, g.r0, 1 - g.r0); g['coste'] = g.p + .01 + g.fee * g.p * (1 - g.p); g = g[g.coste < .97]; g['pl'] = g.gana / g.coste - 1; g['f'] = np.where(g.gi < base.T1, 'E', np.where(g.gi < base.T2, 'L', 'C'))
    loc = np.array([str(a).split(': ', 1)[-1].startswith(str(b)) for a, b in zip(g.q, g.a_)]); g['cls'] = g.mt.astype(str) + np.where(g.mt.astype(str).str.contains('team'), np.where(loc == g.f1.astype(bool), ' fav', ' no fav'), '')
    r_ = g.live / g.p0; E = {'todo': g.p > 0, 'fav>=.55 va mal (<.5x)': (g.p0 >= .55) & (r_ < .5), 'fav>=.55 empata (.5-.95x)': (g.p0 >= .55) & r_.between(.5, .95), 'fav>=.55 gana (>1,2x)': (g.p0 >= .55) & (r_ > 1.2), 'parejo': g.p0 < .45}
    for n, c in E.items():
        for (k, l), h in g[c].groupby(['cls', 'l']):
            for bn, bb in (('*', h.p > 0), ('0,3-0,7', h.p.between(.3, .7))):
                if h[bb].par.nunique() >= 80: F.append(dict(T=T, estado=n, k=k, lado='Más/Sí' if l == 0 else 'Menos/No', tr=bn, **medir(h[bb])))
r = informe(F, 'F6 directo'); r.to_csv(D + '/F6.csv', index=False); print(r[r.pasa].round(3).drop(columns=['pasa']).to_string())
w = r[(r.estado == 'todo') & (r.tr == '*') & r.k.isin(['total_corners', 'soccer_team_totals fav'])]; print(w[['T', 'k', 'lado', 'nE', 'roiE', 'zE', 'nL', 'roiL', 'zL', 'p', 'g']].round(3).to_string())
