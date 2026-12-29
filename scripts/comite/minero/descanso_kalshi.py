"""Uso: descanso_kalshi.py <c_sbr.pkl> <c_kalshi.pkl>"""
import sys, numpy as np, pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor as G
S, K = pd.read_pickle(sys.argv[1]), pd.read_pickle(sys.argv[2]); B = 'l2 rit Ts3 Ts2 TsL Ttpa Tore Tpf Tfta p1 to amar asp Epos Ed2 Eef Ef3 Eftm neu ay_h ay_a alt pista trio'.split()
S = S[S.z.notna()].reset_index(drop=True); sd = S.z.std(); y = (S.z / sd).clip(-3, 3); f = lambda D: D[B].astype(float)
M = lambda s=1: G(max_iter=150, learning_rate=.03, max_depth=4, min_samples_leaf=150, l2_regularization=50, max_features=.4, random_state=s)
o = np.zeros(len(S)); [o.__setitem__(S.temp == t, M().fit(f(S)[S.temp != t], y[S.temp != t]).predict(f(S)[S.temp == t])) for t in S.temp.unique()]
v = np.mean([M(s).fit(f(S), y).predict(f(K)) for s in range(5)], axis=0); e = lambda u: (lambda u: f'n {len(u):4d} {100*(u>0).mean():.1f} % {100*u.mean():+6.1f} % z {u.mean()/(u.std(ddof=1)/len(u)**.5):+.2f}' if len(u) > 5 else f'n {len(u)}')(pd.Series(u).dropna())
print('medias de pistas SBR/Kalshi:', {c: (round(S[c].astype(float).mean(), 2), round(K[c].astype(float).mean(), 2)) for c in B}); print('corr SBR (temporada fuera)', round(np.corrcoef(o, S.z)[0, 1], 4), '| Kalshi', round(np.corrcoef(v, K.z)[0, 1], 4), '| Kalshi recta C1', round(K[['pj', 'z']].corr().iloc[0, 1], 4))
a2 = ((K.trio >= 1.79) & (K.pm >= 1.54)).values; u = pd.Series(np.where(v > 0, K.mas, K.men), K.index)
for p in (.1, .05, .02):
    c = np.quantile(np.abs(o), 1 - p); s = np.abs(v) >= c; print(f'{p:.0%} corte {c:.3f}: todas {e(u[s])} | NUEVAS {e(u[s & ~a2])}', {t: e(u[s & ~a2 & (K.temp == t).values]) for t in ('2025-26', '2026-27')}, '| Más', e(u[s & ~a2 & (v > 0)]), 'Menos', e(u[s & ~a2 & (v < 0)]))
