"""Bloque D: «más seises» y doble sorteo+partido en Polymarket (operaciones reales).  python3 -I bloque_d.py <poly_sel> <ops_sel.tsv> <t20.pkl> <F_bc.pkl> [--ciego]"""
import sys, re, json, gzip, math, warnings, datetime as dt, numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression
warnings.filterwarnings('ignore')
S = {str(x[0]): x for x in json.load(gzip.open(sys.argv[1], 'rt')) if x[6] in ('cricket_most_sixes', 'cricket_toss_match_double')}
A = pd.read_pickle(sys.argv[3]).sort_values(['fecha', 'id']); A = A[A.overs == 20].reset_index(drop=True)
na = lambda s: re.sub(r'\s+', ' ', re.sub(r'\bwomen\b|[^a-z0-9 ]', '', str(s).lower().replace('&', 'and'))).strip()
M = {}; W = {}; f1 = []; H = {}
for r in A.itertuples():   # memoria de seises por equipo (a favor y en contra), k = 5
    a, b = (r.eq1, r.g), (r.eq2, r.g); m = lambda t, j: M.get((t, j), (0, 0))[0] / (M.get((t, j), (0, 0))[1] + 5); f1.append(m(a, 0) - m(b, 0) + m(b, 1) - m(a, 1))
    g = H.get(r.g, 4.); d1, d2 = r.s6_1 - g, r.s6_2 - g; H[r.g] = .998 * g + .001 * (r.s6_1 + r.s6_2)
    for t, j, v in ((a, 0, d1), (b, 0, d2), (a, 1, d2), (b, 1, d1)): q = M.get((t, j), (0, 0)); M[(t, j)] = (q[0] * .97 + v, q[1] * .97 + 1)
A['ds'] = f1; A['le'] = np.log(A.elo1 / (1 - A.elo1)); mod = {}
for g in ('male', 'female'):
    t = A[(A.g == g) & (A.fecha > '2015') & (A.fecha < '2025-10') & (A.nelo >= 5) & (A.met == '')]; y = np.sign(t.s6_1 - t.s6_2).astype(int); mod[g] = LogisticRegression().fit(t[['ds', 'le']], y); print(g, len(t), 'empates', (y == 0).mean().round(3))
IDX = {}
for r in A[A.fecha > '2025-10'].itertuples(): IDX[(r.fecha, na(r.eq1), na(r.eq2), r.g)] = (r, 0); IDX[(r.fecha, na(r.eq2), na(r.eq1), r.g)] = (r, 1)
P = {}
for l in open(sys.argv[2]):
    t, m, o, s, p, q = l.rstrip().split('\t'); x = S.get(m)
    if not x or not x[10]: continue
    d = (x[10] - int(t)) / 60; o = int(o); p = float(p)
    if not 60 <= d <= 1440 or p * float(q) < 1: continue   # antes del sorteo
    la, c = (o, p) if s == 'B' else (1 - o, 1 - p)
    if .02 <= c <= .98 and int(t) > P.get((m, la), (0, 0))[0]: P[(m, la)] = (int(t), c)
G = pd.read_pickle(sys.argv[4]); R = []; sin = 0
for (m, la), (t, c) in P.items():
    x = S[m]; tit = re.sub(r'^[^:]*: ', '', x[4]); eqs = re.split(r' vs\.? ', re.sub(r' - (Most Sixes|Toss Match Double).*|\(Game.*?\)', '', tit)); sel = re.search(r'(?:Most Sixes|Toss Match Double) (.*?)( Winner)?$', x[5]); fem = 'female' if re.search('women|wpl|wbbl', x[4], re.I) else 'male'
    if len(eqs) != 2 or not sel or x[9][0] not in (0, 1, 0., 1.): continue
    f0 = dt.datetime.fromtimestamp(x[10], dt.timezone.utc).date(); k = None
    for d in (0, 1, -1): k = k or IDX.get((str(f0 + dt.timedelta(d)), na(eqs[0]), na(eqs[1]), fem))
    if not k: sin += 1; continue
    r, inv = k; s = na(sel[1]); quien = 'T' if s == 'tie' else 1 if s == na(r.eq1) else 2 if s == na(r.eq2) else None
    if quien is None: continue
    cost = c + .01 + .05 * c * (1 - c); e = dict(id=r.id, fecha=r.fecha, tipo=x[6], la=la, cost=cost, w=x[9][la])
    if x[6] == 'cricket_most_sixes': p = dict(zip(mod[r.g].classes_, mod[r.g].predict_proba([[r.ds, r.le]])[0])); py = p[0] if quien == 'T' else p[1] if quien == 1 else p[-1]
    else:
        z = G[G.id == r.id]; py = np.nan
        if len(z) and quien != 'T' and pd.notna(z.pm.iloc[0]): py = .5 * (z.pm.iloc[0] if quien == 1 else 1 - z.pm.iloc[0])
    e['e'] = (py if la == 0 else 1 - py) - cost; R.append(e)
D = pd.DataFrame(R).sort_values('fecha'); D['r'] = D.w / D.cost - 1; print('sin partido', sin, D.groupby('tipo').agg(n=('id', 'size'), partidos=('id', 'nunique')).to_dict('index'))
def est(y):
    n = y.id.nunique()
    if n < 3: return n, np.nan, np.nan
    g = y.groupby('id').r.agg(['sum', 'size']); m = g['sum'].sum() / g['size'].sum(); q = g['sum'] - m * g['size']; return n, round(m, 3), round(m / (math.sqrt((q ** 2).sum()) / g['size'].sum()), 2)
nv = 0
for t, U in (('cricket_most_sixes', (.05, .10)), ('cricket_toss_match_double', (.03, .06))):
    x = D[D.tipo == t]; e = x.drop_duplicates('id'); c1, c2 = e.fecha.iloc[len(e) // 2], e.fecha.iloc[3 * len(e) // 4]; f = np.where(x.fecha < c1, 'T', np.where(x.fecha < c2, 'E', 'C'))
    for u in U: k = (x.e >= u).values; nv += 1; print(t, u, 'T', est(x[k & (f == 'T')]), 'E', est(x[k & (f == 'E')]))
print(nv, 'variantes')
