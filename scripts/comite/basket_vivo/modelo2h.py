"""Elige el modelo R2 solo con SBR (validación por temporadas) y congela R1 y R2. Uso: python3 -I modelo2h.py <dir_t> <um.pkl> <ncaab.pkl> <salida.json>"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd, json
from comun2h import *
DT, UM, PK, OUT = sys.argv[1:5]
N = pd.read_pickle(PK); N['id'] = N.id.astype(int); U = variables(carga(DT), N[['id', 'to', 'sp']].drop_duplicates('id')); S = pd.read_pickle(UM)[['id', 'l2', 'zt', 'temp']].rename(columns={'zt': 'z'}); D = U.merge(S, on='id'); D = D[D.val & D.rit.notna() & D.sp.notna()].reset_index(drop=True); print('partidos', len(D), D.groupby('temp').size().to_dict())
G = 1 / 1.1; pg = lambda z: np.where(z > 0, G, np.where(z < 0, -1., 0.))
print('sin elegir: siempre Más', est(pg(D.z)), 'siempre Menos', est(pg(-D.z)))
CJ = {'R1': F1, 'B equipos': F1 + ['Epos', 'Ed2', 'Eef', 'Ef3', 'Eftm'], 'C mínimo (ritmo, puntos, línea, hándicap)': ['rit', 'p1', 'l2', 'to', 'asp'], 'D solo ritmo': ['rit'], 'E solo marcador': ['p1', 'l2', 'to', 'asp', 'amar'], 'F ritmo+equipos+final': F1 + ['Epos', 'Ed2', 'Eef', 'Ef3', 'Eftm', 'Tposm', 'Ttov']}
D['Tposm'] = D.TposM; R = {}
def cv(aj):
    p = np.zeros(len(D))
    for t in D.temp.unique(): k = (D.temp == t).values; p[k] = aj(D[~k])(D[k])
    return p
def ver(n, p):
    s = f'{n:45s} corr {np.corrcoef(p, D.z)[0, 1]:.4f}'
    for q in (.05, .10, .20):
        lo, hi = np.quantile(p, q), np.quantile(p, 1 - q); a, b = pg(-D.z)[p <= lo], pg(D.z)[p >= hi]; x = est(np.r_[a, b]); s += f' | {int(q*100)}%: Menos {est(a)[1]:+.1f} Más {est(b)[1]:+.1f} juntos {x[1]:+.1f} z{x[2]:.1f}'
    print(s)
for n, F in CJ.items(): R[n] = cv(lambda d: ridge(d, F)[0]); ver(n, R[n])
from sklearn.ensemble import HistGradientBoostingRegressor as HG
def arb(F):
    def aj(d): m = HG(max_iter=80, learning_rate=.05, max_leaf_nodes=8, min_samples_leaf=300, l2_regularization=50, random_state=0).fit(d[F], d.z.clip(-30, 30)); return lambda q: m.predict(q[F])
    return aj
for n in ('R1', 'B equipos'): R['árboles ' + n] = cv(arb(CJ[n])); ver('árboles ' + n, R['árboles ' + n])
ver('media R1 + árboles', (R['B equipos'] + R['árboles B equipos']) / 2)
p = R['R1']; lo, hi = np.quantile(p, .1), np.quantile(p, .9); print('por temporada R1 10%+10%:', {int(t): tuple(np.round(est(np.r_[pg(-g.z)[p[g.index] <= lo], pg(g.z)[p[g.index] >= hi]])[:2], 1)) for t, g in D.groupby('temp')})
f, c = ridge(D, F1); print('R1', c, 'cortes', round(lo, 2), round(hi, 2)); D.to_pickle(OUT)
