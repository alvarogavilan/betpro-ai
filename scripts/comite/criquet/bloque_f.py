"""Bloque F: críquet T20 en directo con hora de cada bola (ESPN) y precio por minuto (Kalshi).  python3 -I bloque_f.py <enlace.pkl> <enlace_datos.pkl> <t20.pkl> <S20.pkl> [--ciego]"""
import sys, os, math, warnings, collections, bisect, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); warnings.filterwarnings('ignore')
from modelo import X1, LO, estado
R = pd.read_pickle(sys.argv[1]); V, B, P = pd.read_pickle(sys.argv[2]); CI = '--ciego' in sys.argv
R = R[(R.horas > .8) & (R.okg == True)].drop_duplicates('id').sort_values('close').reset_index(drop=True); n = len(R)
R['fase'] = np.where(R.index < n * .5, 'T', np.where(R.index < n * .75, 'E', 'C')); print('partidos', n, R.fase.value_counts().to_dict())
fl = lambda x: float(x) if x not in (None, '') else np.nan
class Pr:
    def __init__(s, t):
        a, c = V[t]; s.a = a // 60; s.m = [x[0] + s.a for x in c]; s.ask = [fl(x[2]) for x in c]; s.bid = [fl(x[1]) for x in c]
    def at(s, mi):
        i = bisect.bisect_right(s.m, mi) - 1
        return (s.bid[i], s.ask[i]) if i >= 0 and mi - s.m[i] <= 30 else (np.nan, np.nan)
def foto(p, sg, ret=60):
    mi = math.ceil((sg + ret) / 60); a, b = p[0].at(mi), p[1].at(mi)
    if not (a[1] + b[1] <= 1.08) or not (.04 <= a[1] <= .96 and .04 <= b[1] <= .96): return None
    return a, b
def roi(q, g): c = q + .07 * q * (1 - q); return g / c - 1
SG = []; F1 = []
for r in R.itertuples():
    p = [Pr(t) for t in r.t]; b = [x for x in B[r.id] if x[2] and x[3]]; eq = [P[r.id]['eq'][i] for i in r.o]
    por = collections.defaultdict(list)
    for x in b:
        if x[0] in (1, 2): por[(x[0], x[3] // 100 % 100)].append(x)
    fin = {k: max(x[2] for x in v) / 1000 for k, v in por.items()}
    def lado(tid):   # posición (0/1) del equipo que batea
        return next((i for i in (0, 1) if str(eq[i]['id']) == str(tid)), None)
    def pon(regla, sg, k, ret=60):
        f = foto(p, sg, ret)
        if f is None or k is None or sg > r.close - 120: return
        for s, j in (('a favor', k), ('en contra', 1 - k)): SG.append((r.id, r.fase, regla, s, f[j][1], roi(f[j][1], r.res[j])))
    for inn in (1, 2):
        z = [x for x in b if x[0] == inn]
        if not z: continue
        bat = lado(collections.Counter(x[16] for x in z).most_common(1)[0][0]); ul = -99; ant = -99
        for i, x in enumerate(sorted(z, key=lambda x: x[3])):
            if x[8]:
                for ret in (60, 180): pon(f'wicket e{inn} +{ret}', x[2] / 1000, bat, ret)
                if i - ul <= 12 and i - ant > 12:
                    for ret in (60, 180): pon(f'dos wickets e{inn} +{ret}', x[2] / 1000, bat, ret)
                    ant = i
                ul = i
        for (k, o), v in por.items():
            if k != inn or len(v) < 6: continue
            c = sum(x[7] or 0 for x in v)
            for nom, s in (('over ≥18', c >= 18), ('over ≤2', c <= 2)):
                if s:
                    for ret in (60, 180): pon(f'{nom} e{inn} +{ret}', fin[(k, o)], bat, ret)
        ini, end = min(x[2] for x in z) / 1000, max(x[2] for x in z) / 1000; vis = 0
        for t in range(int(ini) + 600, int(end), 60):
            f0, f1 = foto(p, t - 600, 0), foto(p, t, 0)
            if f0 and f1 and t >= vis:
                for k in (0, 1):
                    d = sum(f1[k]) / 2 - sum(f0[k]) / 2
                    if d >= .15: pon(f'sube 15 e{inn}', t, k); vis = t + 1200; break
    for o in (0, 4, 6, 10, 15):
        key = (1, 19) if o == 0 else (2, o - 1); sg = fin.get(key) or (max((v for (k, _), v in fin.items() if k == 1), default=None) if o == 0 else None)
        if sg is None or (2, 0) not in fin: continue
        f = foto(p, sg)
        if f is None: continue
        z2 = [x for x in b if x[0] == 2]; ch = lado(collections.Counter(x[16] for x in z2).most_common(1)[0][0])
        if ch is None: continue
        F1.append(dict(id=r.id, fase=r.fase, o=o, close=r.close, a2=f[ch][1], a1=f[1 - ch][1], mid=np.clip((sum(f[ch]) / 2 + 1 - sum(f[1 - ch]) / 2) / 2, .02, .98), y=float(r.res[ch])))
        if o in (0, 10):
            for j in (0, 1):
                q = f[j][1]
                for nom, s in (('favorito .75-.95', .75 <= q <= .95), ('no favorito .05-.25', .05 <= q <= .25)):
                    if s: SG.append((r.id, r.fase, f'{nom} {"descanso" if o == 0 else "over 10"}', 'compra', q, roi(q, r.res[j])))
G = pd.DataFrame(SG, columns='id fase regla lado p r'.split()); 
def est(q):
    if len(q) < 3: return (len(q), None, None)
    m = q.r.mean(); u = (q.r - m).groupby(q.id).sum(); return len(q), round(m, 3), round(m * len(q) / math.sqrt((u ** 2).sum()), 2)
FS = ('T', 'E', 'C') if CI else ('T', 'E'); print(f'{"regla":42s} n, ROI, z por fase')
for (rg, l), q in G.groupby(['regla', 'lado']): print(f'{rg + " · " + l:42s}', *[est(q[q.fase == f]) for f in FS], 'precio', round(q.p.median(), 2))
X = pd.DataFrame(F1); A = pd.read_pickle(sys.argv[3]); S = pd.read_pickle(sys.argv[4]); d0 = pd.Timestamp('2025-10-01')
Z = estado(A[A.id.isin(X.id)], {0, 4, 6, 10, 15}); Z['pm'] = np.nan
for (o, g), h in Z.groupby(['o', 'g']): t = S[(S.f < d0) & (S.g == g) & (S.o == o)]; Z.loc[h.index, 'pm'] = LO().fit(X1(t), t.y).predict_proba(X1(h))[:, 1]
X = X.merge(Z[['id', 'o', 'pm']], on=['id', 'o']); lg = lambda p: np.log(np.clip(p, .01, .99) / (1 - np.clip(p, .01, .99))); sg = lambda z: 1 / (1 + np.exp(-z)); Q = np.c_[lg(X.mid), lg(X.pm)]
def fit(Q, y):
    b = np.zeros(2)
    for _ in range(60): p = sg(Q @ b); H = Q.T @ (Q * (p * (1 - p))[:, None]) + 1e-6 * np.eye(2); b += np.linalg.solve(H, Q.T @ (y - p))
    return b, b / np.sqrt(np.diag(np.linalg.inv(H)))
T = (X.fase == 'T').values; y = X.y.values; b, t = fit(Q[T], y[T]); print('mezcla a,b', b.round(2), 't', t.round(1), 'fotos', T.sum(), 'partidos', X.id.nunique()); X['pb'] = sg(Q @ b)
ids = {i: k % 5 for k, i in enumerate(X.id[T].unique())}; gr = X.id.map(ids)
for k in range(5): m = T & (gr != k).values; X.loc[T & (gr == k).values, 'pb'] = sg(Q[T & (gr == k).values] @ fit(Q[m], y[m])[0])
ll = lambda p, y: round(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)), 4)
for f in FS: q = X[X.fase == f]; print(f, 'log-pérdida precio', ll(q.mid, q.y), 'modelo', ll(np.clip(q.pm, .01, .99), q.y), 'mezcla', ll(q.pb, q.y), len(q))
c = lambda p: p + .07 * p * (1 - p); X['e2'] = X.pb / c(X.a2) - 1; X['e1'] = (1 - X.pb) / c(X.a1) - 1; s2 = X.e2 >= X.e1; X['e'] = X[['e1', 'e2']].max(axis=1); X['r'] = np.where(s2, X.y / c(X.a2), (1 - X.y) / c(X.a1)) - 1
for al, m in (('descanso', X.o == 0), ('todo', X.o >= 0)):
    for u in (.03, .06, .10): q = X[m & (X.e >= u)].sort_values(['close', 'o']).drop_duplicates('id'); print('F1', al, u, *[est(q[q.fase == f]) for f in FS])
