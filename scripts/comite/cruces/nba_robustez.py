"""Robustez de B4 (informativo). Uso: igual que nba_vivo.py"""
import sys, os, io, contextlib
A = os.path.dirname(os.path.abspath(__file__)); G = {'__name__': 'x', '__file__': A + '/nba_vivo.py'}
src = open(G['__file__']).read(); ini = src.split("def med(g)")[0].replace("V = V[(V.ts <= C) & (V.ts > C - 1800)].sort_values('ts').drop_duplicates('tid', keep='last')", "V0 = V.copy()")
with contextlib.redirect_stdout(io.StringIO()): exec(compile(ini, 'v', 'exec'), G); exec(compile(src, 'v2', 'exec'), G2 := {'__name__': 'x', '__file__': G['__file__']})
import numpy as np, pandas as pd; from motor import *
D, V0, D0, p0, tr0, e1, B = G2['D'], G['V0'], G2['D0'], G2['p0'], G2['tr0'], G2['e1'], G2['B']; f = lambda u: tx(est(u)); lo, tlo = G2['lo'], G2['tlo']; S = D[(D.tr <= tlo) & (D.pm <= lo)]
def foto(ids, seg, mas=0, fresca=1800):
    v = V0[V0.id.isin(ids)]; C = np.ceil((v.t0 + seg) / 60) * 60; v = v[(v.ts <= C) & (v.ts > C - 1800)].assign(ed=C - v.ts).sort_values('ts').drop_duplicates('tid', keep='last'); o = []
    for i, g in v.groupby('id'):
        g = g[(g.a - g.b <= 5) & (g.a < 99) & (g.b > 1) & (g.ed <= fresca)]
        if not len(g): continue
        m = (g.a + g.b).values / 2; j = g.iloc[np.argmin(abs(m - 50))]
        if abs((j.a + j.b) / 2 - 50) > 15: continue
        if mas:
            h = g[(g.floor_strike - j.floor_strike - mas).abs() <= .6]
            if not len(h): continue
            j = h.iloc[0]
        p = 1 - j.b / 100; o.append((i, p, 1 - j.y, (1 - j.y) / (p + .07 * p * (1 - p)) - 1, j.ed))
    return pd.DataFrame(o, columns=['id', 'p', 'g', 'u', 'ed'])
k = S.index[S.f == 'K']; x = foto(k, 60); print('edad de la foto (s) a 60 s: mediana', x.ed.median(), 'p90', x.ed.quantile(.9), '| precio medio', x.p.mean().round(3))
for s in (60, 180, 300, 600): print(f'a {s // 60} min', f(foto(k, s).u))
print('foto ≤ 2 min', f(foto(k, 60, 0, 120).u))
for m in (2, 3, 4): y = foto(k, 60, m); print(f'+{m} puntos de margen', f(y.u), 'precio medio', round(float(y.p.mean()), 3))
for c in (.1, .15, .2, .25, .3, .4):
    a, t = np.quantile(p0, c), np.nanquantile(tr0[e1], c); m = (D.tr <= t) & (D.pm <= a); q = np.quantile(p0[e1], c); z0 = -D0.zt.values; T0 = D0.temp.values; w = (tr0 <= t) & (G2['G']['p'] <= np.nanquantile(G2['G']['p'][e1], c)); print(f'corte {c:.0%}: Kalshi', f(D.men[m]), '| SBR ≤2014-15', f(paga(z0[w & e1])), '| 2015-23', f(paga(z0[w & ~e1])))
w = -S.z; print('línea media 1,909: justa', f(paga(w)), '| ½ punto peor', f(paga(w - .5)), '| 1 punto peor', f(paga(w - 1)), '| 2 peor', f(paga(w - 2)))
u = S.men.dropna(); d = u.groupby(S.fecha.loc[u.index]).sum().sort_values(); print('sin los 3 mejores días', f(u[~S.fecha.loc[u.index].isin(d.index[-3:])]), '| meses', {str(m): (len(g), round(100 * g.mean())) for m, g in u.groupby(S.fecha.loc[u.index].dt.strftime('%y-%m'))})
r = np.random.default_rng(1); X = D[D.tr.notna() & D.men.notna()]; me = X.fecha.dt.strftime('%y-%m').values; ti = X.tr.values; b0 = (X.pm <= lo).values; real = X.men[(ti <= tlo) & b0].mean(); o = []
ix = [np.flatnonzero(me == m) for m in np.unique(me)]
for _ in range(1000):
    t = ti.copy()
    for i in ix: t[i] = ti[r.permutation(i)]
    o.append(X.men.values[(t <= tlo) & b0].mean())
print('barajando tríos dentro del mes: al azar', round(100 * np.mean(o), 1), '% · igualan', (np.array(o) >= real).mean())
