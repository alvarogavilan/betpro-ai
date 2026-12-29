"""Minero al descanso. Uso: descanso.py <c_sbr.pkl> <un.pkl> <x.pkl> <c_kalshi.pkl> [--ciego]"""
import sys, os, re, warnings; os.environ['OMP_NUM_THREADS'] = '1'; warnings.filterwarnings('ignore')
import numpy as np, pandas as pd
from concurrent.futures import ProcessPoolExecutor
from sklearn.ensemble import HistGradientBoostingRegressor as G
from sklearn.linear_model import Ridge
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
CI = '--ciego' in sys.argv
def tabla(L):
    X = pd.read_pickle(sys.argv[3]); X = X[X.liga == L]; X = X[['id'] + [c for c in X if c.startswith('x_') and c not in ('x_linea', 'x_hcp', 'x_mov', 'x_nto', 'x_sesgoq', 'x_sesgoh', 'x_dl')]]; X['id'] = X.id.astype(str)
    if L == 'ncaab':
        S = pd.read_pickle(sys.argv[1]); base = [c for c in S if pd.api.types.is_numeric_dtype(S[c]) and not re.search('T$', c) and c not in ('id', 'h', 'a', 'ty', 'temp', 'z', 'zs', 'val', 'rfin', 'pm', 'pj', 'nj', 'mk_h', 'mk_v')]
    else:
        S = pd.read_pickle(sys.argv[2]); base = ['to', 'sp', 'l2', 's2', 'h1', 'v1'] + [f'{s}_{k}' for s in 'hv' for k in 'fga fgm tpa tpm fta ftm ore dre tov pf'.split()]; S['z'] = S['zt']; S['p1'] = S.h1 + S.v1; S['mar1'] = S.h1 - S.v1
        S['rit'] = S.h_fga + S.v_fga + S.h_tov + S.v_tov + .44 * (S.h_fta + S.v_fta) - S.h_ore - S.v_ore; S['dl'] = S.l2 - S.to / 2; S['exc'] = S.p1 - S.to / 2; S['s3'] = S.h_tpm + S.v_tpm - .355 * (S.h_tpa + S.v_tpa); S['ds'] = S.mar1 + S.sp; base += ['p1', 'mar1', 'rit', 'dl', 'exc', 's3', 'ds']
    S['id'] = S.id.astype(str); S = S.merge(X, on='id', how='left').reset_index(drop=True); return S, base + [c for c in X if c != 'id']
def uno(a):
    L, T, te, m = a; S, B = TT[L]; g = S[S[T].notna()]; tr, p = g[g.temp < te], g[g.temp == te]; sd = tr[T].std(); y = (tr[T] / sd).clip(-3, 3)
    if m == 'lineal': med = tr[B].astype(float).median().fillna(0); M = make_pipeline(StandardScaler(), Ridge(3000)).fit(tr[B].astype(float).fillna(med), y); v = M.predict(p[B].astype(float).fillna(med))
    else: v = G(max_iter=150, learning_rate=.03, max_depth=4, min_samples_leaf=150, l2_regularization=50, max_features=.4, random_state=1).fit(tr[B].astype(float), y).predict(p[B].astype(float))
    return pd.DataFrame(dict(i=p.index, L=L, T=T, m=m, v=v))
TT = {L: tabla(L) for L in ('ncaab', 'nba')}
paga = lambda z, k=0: np.where(z > k, .909, np.where(z < k, -1., 0.)); e = lambda u: (len(u), 100 * np.mean(u), np.mean(u) / (np.std(u, ddof=1) / len(u) ** .5) if len(u) > 5 else 0); tx = lambda r: f'n {r[0]:5d} {r[1]:+6.1f} % z {r[2]:+.2f}'
if __name__ == '__main__':
    print({L: (len(S), len(B)) for L, (S, B) in TT.items()}); print('pistas NCAAB:', [b for b in TT['ncaab'][1] if not b.startswith('x_')])
    J = [(L, T, te, m) for L in TT for T in ('z', 'zs') for te in range(2012, 2023) for m in ('lineal', 'arbol') if (TT[L][0].temp == te).any()]
    with ProcessPoolExecutor(3) as ex: P = pd.concat(ex.map(uno, J))
    P.to_pickle('/home/user/ag_datos/minero/p_desc.pkl')
    for (L, T, m), q in P.groupby(['L', 'T', 'm']):
        S = TT[L][0].loc[q.i.values]; v = q.v.values; z0 = S[T].values; el = S.temp.values <= 2017; ln = f'{L} {T} {m:6s} corr ELEGIR {np.corrcoef(v[el], z0[el])[0, 1]:+.4f}'; print(ln, end=' | '); sal = []
        nue = ~((S.trio >= 1.79) & (S.pm >= 1.54)).values if L == 'ncaab' and T == 'z' else np.ones(len(S), bool)
        for p in (.1, .05, .02):
            c = np.quantile(np.abs(v[el]), 1 - p); s = np.abs(v) >= c; z = np.sign(v) * z0; r = e(paga(z[s & el])); rn = e(paga(z[s & el & nue])); ok = r[1] > 0 and r[2] >= 1.5 and r[0] >= 80; print(f'{p:.0%}: {tx(r)} (nuevas {rn[1]:+.1f}){" PASA" if ok else ""}', end=' | ')
            if ok and CI: b = s & ~el; bn = b & nue; sal.append(f'   CIEGO {p:.0%}: {tx(e(paga(z[b])))} | nuevas {tx(e(paga(z[bn])))} | ½ peor nuevas {tx(e(paga(z[bn], .5)))} | temporadas ' + str({int(t): (int((bn & (S.temp.values == t)).sum()), round(float(100 * paga(z[bn & (S.temp.values == t)]).mean()))) for t in np.unique(S.temp.values[bn])}) + f' | lado + {tx(e(paga(z[bn & (v > 0)])))} − {tx(e(paga(z[bn & (v < 0)])))}')
        print(); [print(x) for x in sal]
