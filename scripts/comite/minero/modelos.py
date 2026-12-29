"""Predicciones temporada a temporada, entrenando solo con las anteriores. Uso: modelos.py <x.pkl> <dir salida> <zt|zs|zo>"""
import sys, os, warnings; os.environ['OMP_NUM_THREADS'] = '1'; warnings.filterwarnings('ignore')
import numpy as np, pandas as pd
from concurrent.futures import ProcessPoolExecutor
from sklearn.ensemble import HistGradientBoostingRegressor as G
from sklearn.linear_model import Ridge
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
D = pd.read_pickle(sys.argv[1]); T = sys.argv[3]; y = T + 'n'; X = [c for c in D if c.startswith('x_')]
if T == 'zo': X = [c for c in X if c not in ('x_mov', 'x_sesgoq', 'x_nto', 'x_pml', 'x_sesgoh')]; D['x_linea'] = D.toap; D['x_dl'] = D.toap - D.groupby(['liga', 'temp']).toap.transform(lambda s: s.expanding().mean().shift())
D = D[D[y].notna()].copy(); D['li'] = D.liga.astype('category').cat.codes
arbol = lambda n: G(max_iter=150, learning_rate=.03, max_depth=4, min_samples_leaf=max(60, n // 100), l2_regularization=50, max_features=.4, random_state=1)
def uno(a):
    L, te, m = a; g = D[D.liga == L]; tr = (D[D.dep == g.dep.iloc[0]] if m == 'junto' else g); tr = tr[tr.temp < te]; p = g[g.temp == te]
    if (tr.liga == L).sum() < 600 or not len(p): return None
    Q = X + (['li'] if m == 'junto' else [])
    if m == 'lineal':
        med = tr[Q].median().fillna(0); M = make_pipeline(StandardScaler(), Ridge(3000)); M.fit(tr[Q].fillna(med), tr[y]); v = M.predict(p[Q].fillna(med))
    else: M = arbol(len(tr)); M.fit(tr[Q].astype(float), tr[y]); v = M.predict(p[Q].astype(float))
    return pd.DataFrame({'i': p.index, 'm': m, 'v': v})
if __name__ == '__main__':
    J = [(L, te, m) for L, g in D.groupby('liga') for te in sorted(g.temp.unique()) for m in ('lineal', 'liga', 'junto')]
    with ProcessPoolExecutor(3) as e: R = [r for r in e.map(uno, J) if r is not None]
    P = pd.concat(R).pivot(index='i', columns='m', values='v'); P.to_pickle(f'{sys.argv[2]}/p_{T}.pkl'); print(T, P.shape)
