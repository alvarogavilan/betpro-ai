# Familia B (trío NBA y WNBA) e I (Euroliga). Uso: python3 trios.py <base.pkl> <euroliga.jsonl.gz>
import sys, gzip, json, collections, itertools, numpy as np, pandas as pd
from motor import *
B = pd.read_pickle(sys.argv[1])
def lados(n, X, s, **k):
    for u in ('uM', 'uO'): fila(n, X, np.asarray(s, bool), u, siempre=True, nmin=20, **k)
def rasgos(D, KR=20., LAM=.98, KE=6.):
    """los 10 rasgos de la regla universitaria con días anteriores"""
    D['fta'] = D.fta_h + D.fta_a; D['fou'] = D.fou_h + D.fou_a; M = ('fta', 'fou'); ref = {}; eq = {}; lg = {}; X = np.full((len(D), 10), np.nan); nm = np.zeros(len(D)); i = 0; f = D.dia.values
    V = {m: D[m].where(D[m] > 0).values for m in M}
    while i < len(D):
        j = i
        while j < len(D) and f[j] == f[i]: j += 1
        for r in range(i, j):
            rr = D.refs[r]; nm[r] = min([ref.get(x, np.zeros(8))[1] for x in rr] or [0])
            if len(rr) < 2 or nm[r] < 15 or D.sp[r] != D.sp[r]: continue
            A = [ref[x] for x in rr]; rec = [sum(a[4 * q + 2] / (a[4 * q + 3] + KR) for a in A) for q in (0, 1)]; car = [sum(a[4 * q] / (a[4 * q + 1] + KR) for a in A) for q in (0, 1)]
            Q = [eq.get((D.temp[r], e), np.zeros(4)) for e in (D.h[r], D.a[r])]; e_ = [sum(c[2 * q] / (c[2 * q + 1] + KE) for c in Q) for q in (0, 1)]; X[r] = [*rec, *car, *e_, D.to[r], abs(D.sp[r]), rec[0] * e_[0], rec[1] * e_[1]]
        for r in range(i, j):
            for q, m in enumerate(M):
                v = V[m][r]; L = lg.get((D.temp[r], m))
                if v != v or not L: continue
                x = v - L[0] / L[1]
                for a in D.refs[r]: b = ref.setdefault(a, np.zeros(8)); b[4 * q] += x; b[4 * q + 1] += 1; b[4 * q + 2] = b[4 * q + 2] * LAM + x; b[4 * q + 3] = b[4 * q + 3] * LAM + 1
                for e in (D.h[r], D.a[r]): c = eq.setdefault((D.temp[r], e), np.zeros(4)); c[2 * q] += x; c[2 * q + 1] += 1
        for r in range(i, j):
            for m in M:
                if V[m][r] == V[m][r]: L = lg.setdefault((D.temp[r], m), [0, 0]); L[0] += V[m][r]; L[1] += 1
        i = j
    return X, nm
for lig, D, c1, c2 in (('NBA', B['nba'], 2016, 2020), ('WNBA', B['wnba'], 2021, 2023)):
    D = apuestas(D[D.tipo != 1].reset_index(drop=True).copy()); D['f'] = fases(D, c1, c2); X, nm = rasgos(D); print(f'\n=== {lig}')
    if lig == 'NBA':
        ok = ~np.isnan(X).any(1) & D.z.notna().values; e = ok & (D.f == 1).values
        def fit(m, l=200.):
            Z = X[m]; mu, sd = Z.mean(0), Z.std(0); y = D.z.values[m]; Z = (Z - mu) / sd; b = np.linalg.solve(Z.T @ Z + l * np.eye(10), Z.T @ (y - y.mean())); return lambda q: y.mean() + ((X[q] - mu) / sd) @ b, b
        p = np.full(len(D), np.nan); T = D.temp.values
        for t in np.unique(T[e]): f, _ = fit(e & (T != t)); m = e & (T == t); p[m] = f(m)
        f, b = fit(e); m = ok & (D.f > 1).values; p[m] = f(m); print('B1 coeficientes', dict(zip('rTL rF cTL cF eTL eF total hcap x1 x2'.split(), b.round(2)))); print('corr con puntos−línea: entreno (validación cruzada)', np.corrcoef(p[e], D.z[e])[0, 1].round(3), '· elegir', np.corrcoef(p[ok & (D.f == 2)], D.z[ok & (D.f == 2)])[0, 1].round(3))
        for q in (.05, .1, .2): cola('B1 fórmula del trío reajustada', D, p, q, siempre=True)
    n3 = D.refs.str.len().values; con = n3 >= 2
    for k in (50, 100): lados(f'{lig} B2 algún árbitro con < {k} partidos', D, con & (nm < k) & (D.temp > D.temp.min() + 1))
    ult = {}; ay = np.zeros(len(D)); an = np.zeros(len(D)); h3 = collections.defaultdict(list)
    for i, (rr, d) in enumerate(zip(D.refs, D.dia)): ay[i] = sum(bool(h3[r]) and h3[r][-1] == d - 1 for r in rr); an[i] = sum(sum(x >= d - 3 for x in h3[r][-3:]) >= 2 for r in rr); [h3[r].append(d) for r in rr]
    for k in (1, 2, 3): lados(f'{lig} B3 ≥{k} árbitros pitaron ayer', D, ay >= k)
    lados(f'{lig} B3 ninguno pitó ayer', D, con & (ay == 0)); lados(f'{lig} B3 alguno en su 3.º partido en 4 noches', D, an >= 1); lados(f'{lig} B4 trío incompleto (2)', D, n3 == 2)
    S = {}; o = np.full(len(D), np.nan); x = (D.ph - D.pa + D.sp).clip(-30, 30).values; i = 0
    while i < len(D):
        j = i
        while j < len(D) and D.dia[j] == D.dia[i]: j += 1
        for r in range(i, j): g = lambda a, e: S.get((a, e), (0, 0)); o[r] = sum(g(a, D.h[r])[0] / (g(a, D.h[r])[1] + 10) - g(a, D.a[r])[0] / (g(a, D.a[r])[1] + 10) for a in D.refs[r])
        for r in range(i, j):
            if x[r] != x[r]: continue
            for a in D.refs[r]:
                for e, s in ((D.h[r], 1), (D.a[r], -1)): u = S.get((a, e), (0, 0)); S[(a, e)] = (u[0] + s * x[r], u[1] + 1)
        i = j
    o[~con] = np.nan; m = ~np.isnan(o) & ~np.isnan(x) & (D.f < 3).values; print('B5 corr memoria árbitro-equipo con el hándicap', np.corrcoef(o[m], x[m])[0, 1].round(4))
    for q in (.05, .1): cola(f'{lig} B5 árbitro-equipo a favor', D, o, q, (('alto', 'uH'), ('bajo', 'uV')), siempre=True); cola(f'{lig} B5 árbitro-equipo en contra', D, o, q, (('alto', 'uV'), ('bajo', 'uH')), siempre=True)
fin()
print('\n=== I. Euroliga y Eurocup: ¿el trío mueve los puntos?')
L = [json.loads(l) for l in gzip.open(sys.argv[2], 'rt')]; R = []
for r in L:
    if not r.get('played'): continue
    q = lambda s: sum((s.get('partials') or {}).get(f'partials{k}') or 0 for k in (1, 2, 3, 4))
    s = q(r['local']) + q(r['road'])
    if s < 90: continue
    R.append(dict(c=r['_c'], y=r['_y'], f=r['utcDate'][:10] if r.get('utcDate') else r['date'][:10], h=r['local']['club']['code'], a=r['road']['club']['code'], s=s, refs=[r[k]['code'] for k in ('referee1', 'referee2', 'referee3') if r.get(k)], neu=r.get('isNeutralVenue'), fase=r['phaseType']['code'], sede=(r.get('venue') or {}).get('code')))
E = pd.DataFrame(R).sort_values('f').reset_index(drop=True); E['dia'] = pd.to_datetime(E.f).astype('int64') // {'n': 86400 * 10 ** 9, 'u': 86400 * 10 ** 6, 's': 86400}[E.f.pipe(pd.to_datetime).dtype.str[-2] if False else pd.to_datetime(E.f).dtype.str.split('[')[1][0]]
esp = np.full(len(E), np.nan); eq = {}; lg = {}; i = 0
while i < len(E):
    j = i
    while j < len(E) and E.dia[j] == E.dia[i]: j += 1
    for r in range(i, j):
        k = (E.c[r], E.y[r]); g = lg.get(k) or lg.get((E.c[r], E.y[r] - 1))
        if g: m = g[0] / g[1]; esp[r] = m + sum(eq.get((k, t), (0, 0))[0] / (eq.get((k, t), (0, 0))[1] + 5) for t in (E.h[r], E.a[r]))
    for r in range(i, j):
        k = (E.c[r], E.y[r]); g = lg.setdefault(k, [0, 0])
        if esp[r] == esp[r]:
            for t in (E.h[r], E.a[r]): u = eq.get((k, t), (0, 0)); eq[(k, t)] = (u[0] + (E.s[r] - esp[r]) , u[1] + 1)
        g[0] += E.s[r]; g[1] += 1
    i = j
E['z'] = (E.s - esp).clip(-45, 45); print(len(E), 'partidos; desviación del modelo', E.z.std().round(1))
def trio(vals, K=20):
    S = {}; o = np.full(len(E), np.nan); i = 0
    while i < len(E):
        j = i
        while j < len(E) and E.dia[j] == E.dia[i]: j += 1
        for r in range(i, j):
            if len(E.refs[r]) == 3 and min(S.get(a, (0, 0))[1] for a in E.refs[r]) >= 10: o[r] = sum(S[a][0] / (S[a][1] + K) for a in E.refs[r])
        for r in range(i, j):
            if vals[r] == vals[r]:
                for a in E.refs[r]: u = S.get(a, (0, 0)); S[a] = (u[0] + vals[r], u[1] + 1)
        i = j
    return o
p = trio(E.z.values); E['p'] = p; med = E.y.median()
for n, m in (('todo', E.p.notna()), ('primera mitad', E.p.notna() & (E.y <= med)), ('segunda mitad', E.p.notna() & (E.y > med)), ('Euroliga', E.p.notna() & (E.c == 'E')), ('Eurocup', E.p.notna() & (E.c == 'U'))):
    g = E[m & E.z.notna()]; k = pd.qcut(g.p, 5, labels=False); a = g.z.groupby(k).mean(); print(f'  {n:14s} n {len(g)} corr {np.corrcoef(g.p, g.z)[0, 1]:+.3f} quintiles (puntos − esperado) {a.round(1).tolist()} · alto − bajo {a[4] - a[0]:+.1f} (error {np.sqrt(sum(g.z[k == q].var() / (k == q).sum() for q in (0, 4))):.1f})')
rg = np.random.default_rng(1); c0 = np.corrcoef(E.p[E.p.notna() & E.z.notna()], E.z[E.p.notna() & E.z.notna()])[0, 1]; ref0 = E.refs.copy(); C = []
for _ in range(200):
    E['refs'] = ref0.groupby([E.c, E.y]).transform(lambda s: s.values[rg.permutation(len(s))]); q = trio(E.z.values); m = ~np.isnan(q) & E.z.notna(); C.append(np.corrcoef(q[m], E.z[m])[0, 1])
E['refs'] = ref0; print('  tríos al azar 200 veces: corr media', np.mean(C).round(3), '· iguales o mejores', (np.array(C) >= c0).mean())
s = trio(E.z.values * 0 + 1); vm = memo(E.sede.where(E.sede.notna()), E.dia, E.z); m = ~np.isnan(vm) & E.z.notna(); print('  pista (días anteriores): corr', np.corrcoef(vm[m], E.z[m])[0, 1].round(3))
print('  final a cuatro y neutrales: puntos − esperado', {k: (len(g), round(g.z.mean(), 1)) for k, g in E.groupby('fase')}, '| neutral', E[E.neu == True].z.agg(['size', 'mean']).round(1).to_dict())
E.drop(columns=['p']).to_pickle('/home/user/ag_datos/basket/euro.pkl')
