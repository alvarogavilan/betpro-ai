"""Regla R1 y su robustez. Uso: r1.py <dir> [ciego]"""
import sys, os, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)) + '/../nba_fondo')
from comun import zg, ganancia
D = sys.argv[1]; C = 'ciego' in sys.argv; R = pd.read_parquet(D + '/directo.parquet'); f = lambda y, g: '{1:+6.1f}% n{0:4d} z{2:+5.2f}'.format(*zg(y, g)); E = (0, 1, 2) if C else (0, 1)
U = R[R.v.isin(['V3 pts, ' + x for x in ('2 en 1.er cuarto', '3 en 1.ª parte', '4 antes de acabar el 3.º')]) & (R.lado == 'Menos')].sort_values('t').drop_duplicates(['g', 'j']).copy()
Z = R[R.v.isin(['V0 control pts, ' + x for x in ('2 en 1.er cuarto', '3 en 1.ª parte', '4 antes de acabar el 3.º')]) & (R.lado == 'Menos')].sort_values('t').drop_duplicates(['g', 'j']).copy()
G = lambda d, c, k=1.: pd.Series([ganancia(p * k, w, 'k') if p == p and .05 <= p <= .95 else np.nan for p, w in zip(d[c], d.gana)], index=d.index)
def fila(n, d, y): print(f'{n:44s}', ' | '.join(f(y[d.et == e], d.g[d.et == e]) for e in E), '| todo', f(y[d.et.isin(E)], d.g[d.et.isin(E)]))
print('fases: ENTRENO <1/7/26 | ELEGIR 1/10-14/11/26 | CIEGO 15/11-21/12/26'); fila('R1 a +90 s', U, U.y); fila('control sin faltas, mismo instante', Z, Z.y)
for h in (30, 300, 600): fila(f'R1 a +{h} s (misma línea)', U, G(U, f'p{h}'))
fila('R1 a +180 s', U, U.y2); fila('R1 precio 3 % peor', U, G(U, 'p', 1.03)); fila('R1 precio 2 ¢ peor', U.assign(p=U.p + .02), G(U.assign(p=U.p + .02), 'p'))
for a, b in ((.2, .4), (.4, .5), (.5, .6), (.6, .85)): k = U[U.p.between(a, b - 1e-9)]; fila(f'R1 precio del Menos {a}-{b}', k, k.y)
for v, k in U.groupby('v'): fila(f'R1 {v}', k, k.y)
u = U[U.et.isin(E)]; print('acierto', round(u.gana[u.y.notna()].mean(), 3), 'precio medio', round(u.p[u.y.notna()].mean(), 3), 'cuota media', round((1 / (u.p + .07 * u.p * (1 - u.p)))[u.y.notna()].mean(), 2), 'jugadores', u.j.nunique()); print(u.groupby(u.fecha.str[:7]).apply(lambda k: f(k.y, k.g)).to_string())
d = u.groupby('fecha').y.sum().sort_values(); k = u[~u.fecha.isin(d.index[-3:])]; print('sin los 3 mejores días', f(k.y, k.g)); d = u.groupby('j').y.sum().sort_values(); k = u[~u.j.isin(d.index[-3:])]; print('sin los 3 mejores jugadores', f(k.y, k.g))
rng = np.random.default_rng(0); gs = u.g.unique(); r = [u.y[u.g.isin(rng.choice(gs, len(gs) // 2, False))].mean() for _ in range(500)]; print('500 mitades al azar: positivas', np.mean(np.array(r) > 0))
