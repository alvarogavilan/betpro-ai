"""Pruebas de C1 Más 10 %. Uso: igual que ncaab_vivo.py"""
import sys, os, io, contextlib
A = os.path.dirname(os.path.abspath(__file__)); G = {'__name__': 'x', '__file__': A + '/ncaab_vivo.py'}
with contextlib.redirect_stdout(io.StringIO()): exec(compile(open(G['__file__']).read(), 'nv', 'exec'), G)
from motor import *; D, S, k, compra, q = G['D'], G['S'], G['k'], G['compra'], G['q']; e = (S.temp <= 2014).values; f3 = (S.temp >= 2018).values; f2 = ~e & ~f3; z = S.z.values; c0 = k['PJ10']; m = D.pj >= c0
def c(mas=0, ret=60, mm=None): x = D[m if mm is None else mm]; o = [(i, t, *(compra(i, ret, 1, mas) or [np.nan] * 4)) for i, t in zip(x.id, x.fecha)]; return pd.DataFrame(o, columns='id fecha p g u L'.split()).dropna(subset=['u'])
print('1 cortes')
for p in (.05, .075, .1, .125, .15, .2, .3): h = np.nanquantile(S.pj[e], 1 - p); s = (S.pj >= h).values; print(f'  {p:.1%} (≥{h:.2f}) Kalshi {q(D.mas[D.pj >= h])} | SBR {q(paga(z[s & e]))} / {q(paga(z[s & f2]))} / {q(paga(z[s & f3]))}')
print('2 momento', {f'{r // 60} min': q(c(0, r).u) for r in (60, 180, 300, 600)}); b = c(); w = D.z[m].values; print('  precio medio de compra', b.p.mean().round(3)); u3 = b.g / ((b.p + .07 * b.p * (1 - b.p)) * 1.03) - 1
print('3 cuota 3 % peor', q(u3), '| línea media a 1,87: justa', q(paga(w, 1.87)), '½ peor', q(paga(w - .5, 1.87)), '1 peor', q(paga(w - 1, 1.87)), '2 peor', q(paga(w - 2, 1.87))); s = (S.pj >= c0).values
for n, a in (('SBR elegir', f2), ('SBR ciego', f3)): print('  ', n, 'justa a 1,909', q(paga(z[s & a])), '| ½ peor', q(paga(z[s & a] - .5)), '| 1 peor', q(paga(z[s & a] - 1)))
d = b.groupby('fecha').u.agg(['sum', 'size']); top = d['sum'].sort_values().index[-3:]; print('4 sin los 3 mejores días', q(b.u[~b.fecha.isin(top)])); print('5 por mes', {n: (len(g), round(100 * g.u.mean())) for n, g in b.groupby(b.fecha.dt.strftime('%y-%m'))})
r = np.random.default_rng(2); X = D[D.mas.notna() & D.trio.notna()].reset_index(drop=True); me = X.fecha.dt.strftime('%y-%m').values; ix = [np.flatnonzero(me == v) for v in np.unique(me)]; co = G['co']; real = X.mas[X.pj >= c0].mean(); o1, o2 = [], []
for _ in range(1000):
    j = np.arange(len(X))
    for i in ix: j[i] = r.permutation(i)
    o1.append(X.mas.values[(co[0] + co[1] * X.pm.values + co[2] * X.trio.values[j]) >= c0].mean()); o2.append(X.mas.values[X.pj.values[j] >= c0].mean())
print('6 barajar tríos: media %.1f %%, igualan %.1f %% | barajar predicción: media %.1f %%, igualan %.1f %%' % (100 * np.mean(o1), 100 * np.mean(np.array(o1) >= real), 100 * np.mean(o2), 100 * np.mean(np.array(o2) >= real)))
F = ['rit', 'su', 'p1', 'l2', 'to', 'trio']; S['su'] = S.Ts3 + S.Ts2 + S.TsL; D['su'] = D.Ts3 + D.Ts2 + D.TsL; E = S[e].dropna(subset=F + ['z']); be = np.linalg.lstsq(np.c_[np.ones(len(E)), E[F]], E.z.clip(-30, 30), rcond=None)[0]; g = lambda x: np.c_[np.ones(len(x)), x[F]] @ be; h = np.quantile(g(E), .9); s7 = g(S) >= h; m7 = g(D) >= h; print('7 modelo de cero', dict(zip(['cte'] + F, be.round(3))), f'corte {h:.2f}: SBR elegir {q(paga(z[s7 & f2]))} | ciego {q(paga(z[s7 & f3]))} | Kalshi {q(D.mas[m7])}', {t: q(D.mas[m7 & (D.temp == t)]) for t in ('2025-26', '2026-27')}, 'coinciden', int((m7 & m).sum()))
mu = b.u.mean(); v = d['sum'] - mu * d['size']; print('8 z agrupada por día', round(mu / (np.sqrt((v ** 2).sum()) / len(b)), 2), 'días', len(d), 'días verdes', round(100 * (d['sum'] > 0).mean()))
for n in (2, 4, 6): y = c(n); print(f'9 margen +{n}: {q(y.u)} precio medio {y.p.mean():.3f}')
a2 = (D.trio >= 1.79) & (D.pm >= 1.54); print('10 sin A2', q(D.mas[m & ~a2]), {t: q(D.mas[m & ~a2 & (D.temp == t)]) for t in ('2025-26', '2026-27')}, '| A2 fuera de C1', q(D.mas[a2 & ~m]), '| A2 y C1', q(D.mas[a2 & m]))
a2s = ((S.trio >= 1.79) & (S.pm >= 1.54)).values; print('   SBR sin A2: elegir', q(paga(z[s & ~a2s & f2])), '| ciego', q(paga(z[s & ~a2s & f3])))
print('apuestas por mes', {n: len(g) for n, g in D[m].groupby(D.fecha.dt.strftime('%y-%m'))}, 'partidos medidos por mes', D.groupby(D.fecha.dt.strftime('%y-%m')).size().to_dict())
