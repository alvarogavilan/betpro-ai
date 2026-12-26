"""Bloque E3: mezcla precio + modelo propio en el descanso y la 2.ª entrada (Betfair BBL/WBBL).  python3 -I bloque_e3.py <X_e.pkl> <t20.pkl> <S20.pkl> [--ciego]"""
import sys, os, math, json, warnings, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); warnings.filterwarnings('ignore')
from modelo import X1, LO, estado
X = pd.read_pickle(sys.argv[1]); A = pd.read_pickle(sys.argv[2]); S = pd.read_pickle(sys.argv[3]); OV = {0, 4, 6, 10}
lg = lambda p: np.log(np.clip(p, .01, .99) / (1 - np.clip(p, .01, .99)))
X = X[((X.inn == 1) & (X.ov == 20)) | ((X.inn == 2) & X.ov.isin([4, 6, 10]))].copy(); X['o'] = np.where(X.inn == 1, 0, X.ov)
Z = estado(A[A.id.isin(X.id)], OV); Z['pm2'] = np.nan
ini = X.drop_duplicates('id').groupby(['lg', 's']).fecha.min(); idt = X.drop_duplicates('id').set_index('id')
Z['lgs'] = [(idt.lg[i], idt.s[i]) for i in Z.id]
for k, q in Z.groupby('lgs'):
    for o, h in q.groupby('o'):
        t = S[(S.f < ini[k]) & (S.g == h.g.iloc[0]) & (S.o == o)]; Z.loc[h.index, 'pm2'] = LO().fit(X1(t), t.y).predict_proba(X1(h))[:, 1]
X = X.merge(Z[['id', 'o', 'pm2']], on=['id', 'o']); X['lq'] = lg(1 - X.q1); X['lm'] = lg(X.pm2); X['y'] = 1 - X.w1
def fit(Q, y, n=60):
    b = np.zeros(Q.shape[1])
    for _ in range(n): p = 1 / (1 + np.exp(-Q @ b)); H = Q.T @ (Q * (p * (1 - p))[:, None]); b += np.linalg.solve(H, Q.T @ (y - p))
    return b, b / np.sqrt(np.diag(np.linalg.inv(H)))
F = lambda d: d[['lq', 'lm']].values.astype(float)
ll = lambda p, y: -np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)); sg = lambda z: 1 / (1 + np.exp(-z))
fases = {'T': [(X.s == 10, X.s == 11), (X.s == 11, X.s == 10)], 'E': [(X.fase == 'T', X.fase == 'E')]}
if '--ciego' in sys.argv: fases['C'] = [(X.fase != 'C', X.fase == 'C')]
X['pb'] = np.nan
for f, L in fases.items():
    for tr, te in L: b, t = fit(F(X[tr]), X[tr].y.values); X.loc[te, 'pb'] = sg(F(X[te]) @ b); print(f, 'a,b', b.round(2), 't', t.round(1), 'n', tr.sum())
b, t = fit(F(X[X.fase != 'C']), X[X.fase != 'C'].y.values); print('a,b ENTRENO+ELEGIR', b.round(3), t.round(1)); json.dump(list(b), open('/tmp/claude-0/s/121186258727/scratchpad/crq/ab.json', 'w'))
for f in fases: q = X[X.fase == f]; print(f, 'log-pérdida precio', round(ll(sg(q.lq), q.y), 4), 'modelo', round(ll(sg(q.lm), q.y), 4), 'mezcla', round(ll(q.pb, q.y), 4), len(q))
C = .05; X['e2'] = X.pb * (1 + (X.o2 - 1) * (1 - C)) - 1; X['e1'] = (1 - X.pb) * (1 + (X.o1 - 1) * (1 - C)) - 1; X['e'] = X[['e1', 'e2']].max(axis=1); X['r'] = np.where(X.e2 >= X.e1, X.rB, X.rA); X['cu'] = np.where(X.e2 >= X.e1, X.o2, X.o1)
def est(r): n = len(r); return (n, round(r.mean(), 3), round(r.mean() / (r.std() / math.sqrt(n)), 2)) if n > 2 else (n, None, None)
for al, m in (('descanso', X.o == 0), ('descanso+2.ª', X.o >= 0)):
    for u in (.03, .06, .10):
        y = X[m & (X.e >= u)].sort_values(['fecha', 'id', 'o']).drop_duplicates('id'); print(al, u, {f: est(y.r[y.fase == f]) for f in fases}, 'cuota', round(y.cu.median(), 2) if len(y) else '')
X.to_pickle('/tmp/claude-0/s/121186258727/scratchpad/crq/X_e3.pkl')
