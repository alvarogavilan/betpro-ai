"""R1: línea 1 punto peor, euros de 2026 con 50 € por apuesta, y qué se pierde por tardar. Uso: euros.py <dir>"""
import sys, os, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)) + '/../nba_fondo')
from comun import zg, ganancia
D = sys.argv[1]; R = pd.read_parquet(D + '/directo.parquet'); A = pd.read_parquet(D + '/nba.parquet', columns=['id', 'j', 'pts', 'min', 'e_min', 'e_pts']).rename(columns=dict(id='g'))
U = R[R.v.isin(['V3 pts, ' + x for x in ('2 en 1.er cuarto', '3 en 1.ª parte', '4 antes de acabar el 3.º')]) & (R.lado == 'Menos')].sort_values('t').drop_duplicates(['g', 'j']).merge(A, on=['g', 'j'], how='left')
f = lambda y, g: '{1:+6.1f}% n{0:4d} z{2:+5.2f}'.format(*zg(y, g)); print('liquidación Kalshi = acta', ((U.pts < U.L) == (U.gana == 1)).mean().round(4), 'sin acta', U.pts.isna().sum())
def fases(n, y): print(f'{n:34s}', ' | '.join(f(y[U.et == e], U.g[U.et == e]) for e in (0, 1, 2)), '| todo', f(y, U.g))
G = lambda c, w: pd.Series([ganancia(p, x, 'k') if p == p and .05 <= p <= .95 else np.nan for p, x in zip(U[c], w)])
fases('R1', U.y); fases('línea 0,5 peor (empate = nulo)', G('p', np.where(U.pts < U.L - .5, 1., np.where(U.pts == U.L - .5, U.p + .07 * U.p * (1 - U.p), 0.)))); fases('línea 1 punto peor', G('p', (U.pts < U.L - .5).astype(float))); fases('media ≥28 min', U.y.where(U.e_min >= 28)); fases('media <28 min', U.y.where(U.e_min < 28))
c = U.p + .07 * U.p * (1 - U.p); k = U.y.notna()
for cu in (1.95, 1.90, 1.87, 1.83): print('acierto real contra cuota fija', cu, '→', round(100 * (U.gana[k & U.p.between(.45, .60)].mean() * cu - 1), 1), '% en líneas con precio 0,45-0,60; n', int((k & U.p.between(.45, .6)).sum()), 'acierto', U.gana[k & U.p.between(.45, .6)].mean().round(3), 'precio medio', U.p[k & U.p.between(.45, .6)].mean().round(3))
for n, y in (('+30 s', G('p30', U.gana)), ('+90 s', U.y), ('+180 s', U.y2), ('+300 s', G('p300', U.gana)), ('+600 s', G('p600', U.gana))):
    q = U.fecha.between('2026-01-01', '2026-12-31') & y.notna(); print(f'2026, 50 € por apuesta, compra {n}: {q.sum()} apuestas, acierto {U.gana[q].mean():.1%}, {50 * y[q].sum():+.0f} € ({100 * y[q].mean():+.1f} %), apostado {50 * q.sum()} €')
q = k & (U.fecha >= '2026-01-01'); m = (50 * U.y[q]).cumsum(); print('peor bajón', round((m - m.cummax()).min()), '€; por mes', (50 * U.y[q]).groupby(U.fecha[q].str[:7]).agg(['size', 'sum']).round(0).T.to_string()); print('días con apuesta', U.fecha[q].nunique(), 'por día', round(q.sum() / U.fecha[q].nunique(), 1), 'horquilla: el Más costó de media', '')
