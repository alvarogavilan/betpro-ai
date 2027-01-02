"""Tabla de precios de jugador a T−10 min (Kalshi: compra real de los dos lados; Polymarket: primera compra real de T−35 a T+5) → datos/K.parquet, datos/P.parquet. No calcula ganancias."""
import sys, numpy as np, pandas as pd
sys.path.insert(0, '/home/user/betpro-ai/scripts/comite/nba_fondo'); N = '/tmp/claude-0/s/121186258727/scratchpad/nba'
import cotiza; from cotiza import Kalshi, props_kalshi
cotiza.KS = {**cotiza.KS, '2D': 'dd'}
J = pd.read_parquet(N + '/jf.parquet', columns=['id', 'j', 'nn', 't', 'fecha', 'tipo', 'juega']).drop_duplicates(['id', 'j']); J['T'] = J.t.astype('datetime64[ns, UTC]').astype('int64') // 10 ** 9
X = props_kalshi(N, J)[['id', 'j', 'c', 'x', 'y', 'tid']]; X = X.merge(J[['id', 'j', 'T', 'fecha', 'tipo', 'juega']], on=['id', 'j']); X.loc[X.c == 'dd', 'x'] = .5
A = Kalshi(N, X.tid.unique())
for m in (10, 5): q = np.array([A.cot(t, T - 60 * m) for t, T in zip(X.tid, X['T'])]); X[f'am{m}'], X[f'an{m}'] = q[:, 1], 1 - q[:, 0]
X['am'], X['an'] = X.am10, X.an10; n0 = len(X); X = X[((X.am + X.an - 1) <= .12) & X.y.notna()]; X['k'] = (X.x + .5).round().astype(int); X['j'] = X.j.astype('int64'); X.drop(columns=['am10', 'an10']).to_parquet('datos/K.parquet')
print(n0, len(X)); d = X.groupby('fecha').size().sort_index().cumsum() / len(X); print('corte 40 %', d[d >= .4].index[0], '70 %', d[d >= .7].index[0]); X['m'] = X.fecha.str[:7]; print(X.groupby(['m', 'c']).size().unstack())
P = pd.read_parquet(N + '/xp_p.parquet', columns=['id', 'j', 'c', 'x', 'ra', 'rb', 'am', 'an', 'fecha', 'tipo', 'juega']); P['k'] = (P.x + .5).round().astype(int); P['j'] = P.j.astype('int64'); P.to_parquet('datos/P.parquet'); print(len(P), (P.x % 1 == .5).mean())
