"""Robustez de R1/R2 en SBR (validación por temporadas) y congelado. Uso: python3 -I robustez2h.py <d2h.pkl> <modelo.json>"""
import sys, os, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun2h import *
D = pd.read_pickle(sys.argv[1]); G = 1 / 1.1; pg = lambda z: np.where(z > 0, G, np.where(z < 0, -1., 0.)); F2 = F1 + ['Epos', 'Ed2', 'Eef', 'Ef3', 'Eftm']; J = {}
def cv(D, F, zz='z'):
    p = np.zeros(len(D))
    for t in D.temp.unique(): k = (D.temp == t).values; p[k] = ridge(D[~k], F, zz)[0](D[k])
    return p
for nom, F in (('R1', F1), ('R2', F2)):
    p = cv(D, F); z = D.z.values; out = lambda q, x=0, m=slice(None): (lambda lo, hi: np.r_[pg(-z - x)[p <= lo], pg(z - x)[p >= hi]])(np.quantile(p, q), np.quantile(p, 1 - q)); f = lambda u: '%5d ac %.1f%% %+.1f%% z%.2f' % (len(u), 100 * (u > 0).sum() / (u != 0).sum(), *est(u)[1:])
    print(nom, '| umbrales', {q: f(out(q)) for q in (.02, .05, .1, .15, .2, .3)}); print('   línea peor en 0,5/1/1,5/2 puntos (10%)', [f(out(.1, x)) for x in (.5, 1, 1.5, 2)])
    lo, hi = np.quantile(p, .1), np.quantile(p, .9); s = np.where(p <= lo, -1, np.where(p >= hi, 1, 0)); D['s'] = s; D['u'] = pg(z * s) * (s != 0); K = D[s != 0]
    print('   temporadas', {int(t): f'{100 * g.u.mean():+.0f}% ({len(g)})' for t, g in K.groupby('temp')}); b = K.groupby('temp').u.sum().idxmax(); print('   sin la mejor temporada', f(K[K.temp != b].u.values)); d = K.groupby('fecha').u.agg(['sum', 'size']); m = K.u.mean(); print('   z por días', round(m / (np.sqrt(((d['sum'] - m * d['size']) ** 2).sum()) / len(K)), 2), '· días verdes %.0f%%' % (100 * (d['sum'] > 0).mean()), '· por mes', round(len(K) / 12 / 5), {('Menos' if a < 0 else 'Más'): f(g.u.values) for a, g in K.groupby('s')})
    rg = np.random.default_rng(1); az = []; idx = D.groupby('temp').indices
    for _ in range(1000):
        s2 = s.copy()
        for i in idx.values(): s2[i] = rg.permutation(s[i])
        az.append(pg(z * s2)[s2 != 0].mean())
    print('   azar: 1.000 repartos, media %+.1f%%, máximo %+.1f%%, iguales o mejores %d' % (100 * np.mean(az), 100 * max(az), sum(a >= m for a in az))); print('   ciego SBR 2018-20 los dos lados juntos (este modelo, validación cruzada)', f(K[K.temp >= 2018].u.values))
    # solo pasado: ajuste con ≤2014, cortes de entonces, examen 2018-20 (la prueba de verdad)
    A, C = D[D.temp < 2015], D[D.temp >= 2018]; pa = cv(A, F); l0, h0 = np.quantile(pa, .1), np.quantile(pa, .9); g = ridge(A, F)[0]; pc = g(C); print('   ajustado solo ≤2014-15 → 2018-21:', f(np.r_[pg(-C.z.values)[pc <= l0], pg(C.z.values)[pc >= h0]]))
    X = D[F].values.astype(float); mu, sd = X.mean(0), X.std(0) + 1e-9; Z = (X - mu) / sd; t = D.z.clip(-30, 30).values; bb = np.linalg.solve(Z.T @ Z + 300 * np.eye(len(F)), Z.T @ (t - t.mean())); J[nom] = dict(F=F, mu=mu.tolist(), sd=sd.tolist(), b=bb.tolist(), m=float(t.mean()), lo=float(lo), hi=float(hi), lo5=float(np.quantile(p, .05)), hi5=float(np.quantile(p, .95)))
json.dump(J, open(sys.argv[2], 'w'), indent=0)
