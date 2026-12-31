"""P1-P6 con cuota real de jugador. Uso: previas.py <dir> <dk|kalshi> → <dir>/prev_<fuente>_{ap,ci}.parquet (columnas v, lado, y, g, et). Imprime ENTRENO y ELEGIR.
dk: apertura (oo/ou, lo) y última (co/cu, lc) de ESPN BET / DraftKings. kalshi: compra real 10 min antes, línea principal."""
import sys, os, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from marcas import base, marcas
D, Q = sys.argv[1:3]; A = base(D); M = marcas(A)
if os.path.exists(D + '/tecn.parquet'):
    t = pd.read_parquet(D + '/tecn.parquet'); t = t[t.a_una == 1][['id', 'j']].drop_duplicates(); M = pd.concat([M, t.assign(v='P4 a una técnica de la sanción', st='pts')])
Y = A[['id', 'j', 'f', 'min', 'pts', 'reb', 'ast', 'pra']]
if Q == 'dk':
    K = pd.read_parquet(D + '/dk_nba.parquet').merge(Y, on=['id', 'j']); K = K[K.c.isin(['pts', 'reb', 'ast', 'pra'])]; K['r'] = np.select([K.c == c for c in ('pts', 'reb', 'ast', 'pra')], [K[c] for c in ('pts', 'reb', 'ast', 'pra')])
    K['et'] = np.where(K.f <= '2025-06-30', 0, np.where(K.f <= '2026-06-30', 1, 2)); F = []
    for m, l, o, u in (('ap', 'lo', 'oo', 'ou'), ('ci', 'lc', 'co', 'cu')):
        k = K[K[l].notna() & K[o].notna()].copy(); k['d'] = (1 / k[o] - 1 / k[u]).abs(); k = k.sort_values('d').drop_duplicates(['id', 'j', 'c'])
        F += [k.assign(m=m, lado='Más', y=np.where(k.r > k[l], k[o] - 1, np.where(k.r == k[l], 0, -1.)), q=k[o], L=k[l]), k.assign(m=m, lado='Menos', y=np.where(k.r < k[l], k[u] - 1, np.where(k.r == k[l], 0, -1.)), q=k[u], L=k[l])]
else:
    X = pd.read_parquet('/tmp/claude-0/s/121186258727/scratchpad/nba/xp_k.parquet', columns='id j c x med am an ym yn fecha'.split()); X = X[X.c.isin(['pts', 'reb', 'ast'])]; X['d'] = (X.med - .5).abs(); X = X.sort_values('d').drop_duplicates(['id', 'j', 'c']); X = X[X.d <= .22]
    X['et'] = np.where(X.fecha < '2026-03-01', 0, np.where(X.fecha < '2026-07-01', 1, 2)); X['id'] = X.id.astype('int64'); X['j'] = X.j.astype('int64'); X['L'] = X.x
    F = [X.assign(m='ci', lado='Más', y=X.ym, q=1 / X.am), X.assign(m='ci', lado='Menos', y=X.yn, q=1 / X.an)]; X = X.merge(Y[['id', 'j', 'f']], on=['id', 'j']); F = [z.merge(Y[['id', 'j', 'f']], on=['id', 'j']) for z in F]
F = pd.concat(F); print('jugador-mercado', len(F) // 2, 'por fase', F.groupby('et').id.nunique().to_dict())
for m, k in F.groupby('m'):
    z = k.merge(M, on=['id', 'j']); z = z[[c in s.split() for c, s in zip(z.c, z.st)]]; z['v'] = z.v + ': ' + z.c; t = k.assign(v='TODOS: ' + k.c)
    z = pd.concat([t, z]); z['g'] = z.id; z[['v', 'lado', 'y', 'g', 'et', 'f', 'j', 'c', 'q', 'L']].to_parquet(f'{D}/prev_{Q}_{m}.parquet')
