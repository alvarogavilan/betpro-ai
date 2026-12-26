"""Fútbol: comentario de ESPN (cada tiro) contra compras reales de Polymarket. Uso: python3 futbol.py <dir datos> <dir ops_poly + espn_totales> [abrir]"""
import sys, re, bisect
import numpy as np
from collections import defaultdict, Counter
from sklearn.linear_model import LogisticRegression
from comun import *
S, O = sys.argv[1:3]; ABRIR = 'abrir' in sys.argv
E = {r['id']: r for r in lee(O + '/espn_totales.jsonl.gz') if r.get('ok') and r.get('periodo') == 2}
C = {}
for r in lee(S + '/dsuc__fut_*.jsonl.gz'):
    if len(r['c']) > 60 and r['id'] in E: C[r['id']] = r
OPS = {}
for r in lee(O + '/ops_poly_*.jsonl.gz'):
    if r['id'] in C:
        OPS[r['id']] = (r['inicio'], {(m['clase'], m['linea'], l): ([x[0] for x in m['ops'] if x[1] == l and x[3] >= 1], [x[2] for x in m['ops'] if x[1] == l and x[3] >= 1]) for m in r['mercados'] if m['clase'] in ('ft', 'ht') for l in 'ou'})
G = {i: dict(C[i], ini=OPS[i][0], g=[x for x in E[i]['goles'] if x and x[0] is not None]) for i in OPS}
G = {i: r for i, r in G.items() if len(r['g']) == int(E[i]['gl']) + int(E[i]['gv'])}
print('con comentario', len(C), 'con precio', len(G)); c1, c2 = cortes([r['ini'] for r in G.values()]); fase = lambda i: 0 if G[i]['ini'] < c1 else 1 if G[i]['ini'] < c2 else 2
print('cortes', *(datetime.utcfromtimestamp(c).date() for c in (c1, c2)), Counter(r['liga'] for r in G.values()).most_common(12))
A = defaultdict(list); cos = lambda p: p + .01 + .05 * p * (1 - p)


def precio(i, t, lado, clase='ft', lin=None):
    """primera compra real entre t+60 s y t+6 min; línea: la más cercana a 0,50 según la última compra ANTERIOR a t (de cualquiera de los dos lados)"""
    ini, M = OPS[i]; a = (t - ini) / 60
    if lin is None:
        mejor = None
        for L in (.5, 1.5, 2.5, 3.5):
            for l in 'ou':
                T, P = M.get((clase, L, l), ((), ())); k = bisect.bisect_right(T, a) - 1
                if k >= 0 and T[k] > a - 15 and (mejor is None or abs(P[k] - .5) < mejor[0]): mejor = (abs(P[k] - .5), L)
        if not mejor: return None
        lin = mejor[1]
    T, P = M.get((clase, lin, lado), ((), ())); k = bisect.bisect_left(T, a + 1)
    if k >= len(T) or T[k] > a + 6 or not .13 <= P[k] <= .85: return None
    n = sum(m < 46 for m, *_ in G[i]['g']) if clase == 'ht' else len(G[i]['g'])
    return cos(P[k]), (n > lin) == (lado == 'o'), P[k], lin


def ap(v, i, t, lado, **k):
    q = t and precio(i, t, lado, **k)
    if q: A[v].append((fase(i), *q, i))


ZON = ['very close range', 'six yard box', 'centre of the box', 'side of the box', 'outside the box', 'long range|more than 3\\d|more than 4\\d', 'difficult angle']
def xf(tx): return [bool(re.search(z, tx)) for z in ZON] + ['header' in tx, 'enalty' in tx, 'fast break' in tx, 'through ball' in tx, 'cross' in tx, 'set piece|free kick' in tx]
TI = re.compile(r'^(Attempt|Goal!|Penalty (saved|missed)|.* hits the (bar|(left|right) post))'); mn = lambda s: int(re.match(r'\d+', s)[0]) if s and re.match(r'\d+', s) else None
for r in G.values():
    r['t0'] = {}
    for w, per, m, tp, _ in r['k']:
        if tp == 'Kickoff': r['t0'][1] = ts(w)
        if tp == 'Start 2nd Half': r['t0'][2] = ts(w)
        if tp == 'Halftime': r['t0']['ht'] = ts(w)
    r['ti'] = [(mn(m), "45'+" in (m or ''), xf(x), x.startswith('Goal') or tp in ('Penalty - Scored',)) for _, m, w, tp, x in r['c'] if TI.match(x) and mn(m) is not None and not x.startswith('Own')]
X = [t[2] for r in G.values() if r['ini'] < c1 for t in r['ti']]; Y = [t[3] for r in G.values() if r['ini'] < c1 for t in r['ti']]
mo = LogisticRegression(max_iter=2000).fit(np.array(X, float), Y); print('tiros', len(X), 'gol', np.mean(Y).round(3), dict(zip([z[:14] for z in ZON] + ['cabeza', 'penalti', 'contra', 'pase', 'centro', 'parado'], mo.coef_[0].round(2))))
F = defaultdict(dict)
for i, r in G.items():
    T0 = r['t0']; h = lambda m: (T0[1] + 60 * m) if m <= 45 and T0.get(1) else (T0[2] + 60 * (m - 45)) if T0.get(2) else None
    xg = mo.predict_proba(np.array([t[2] for t in r['ti']], float))[:, 1] if r['ti'] else []
    for m, t in ((30, h(30)), (45, T0.get('ht')), (60, h(60))):
        if not t: continue
        n = sum(1 for x, *_ in r['g'] if x <= m); s = sum(q for q, z in zip(xg, r['ti']) if z[0] <= m); F['ocas', m][i] = (s - n, t)
        F['faltas', m][i] = (sum(1 for _, q, w, tp, x in r['c'] if tp == 'Foul' and x.startswith('Foul') and (mn(q) or 99) <= m), t)
        F['tiros', m][i] = (sum(z[0] <= m for z in r['ti']), t)
    ro = [ts(w) for w, per, m, tp, _ in r['k'] if tp == 'Red Card' and w and (mn(m) or 99) < 70]
    if ro: ap('R roja antes del 70 → Más', i, min(ro), 'o'); ap('R roja antes del 70 → Menos', i, min(ro), 'u')
    for _, m, w, tp, x in r['c']:
        if tp == 'Substitution' and w and (mn(m) or 0) < 85:
            q = re.search(r'\. (.+?) replaces (.+?)( because of an injury)?\.', x)
            if q and (q[1] in r['por'] or q[2] in r['por']): ap('PO portero sustituido → Más', i, ts(w), 'o'); break
    d = [ts(w) for _, m, w, tp, x in r['c'] if tp == 'Start Delay' and w and 46 <= (mn(m) or 0) < 80]
    if len(d) >= 3: ap('D ≥3 parones en la 2.ª parte antes del 80 → Más', i, d[2], 'o'); ap('D ≥3 parones en la 2.ª parte antes del 80 → Menos', i, d[2], 'u')
    for _, m, w, tp, x in r['c']:
        q = re.search(r'announced (\d+) minutes? of added', x)
        if q and (mn(m) or 0) >= 90 and int(q[1]) >= 8:
            n = sum(1 for z, *_ in r['g'] if z <= 90 and True); t = ts(w) or (h(90)); ap('A añadido ≥8 → Más (siguiente gol)', i, t, 'o', lin=n + .5); break
for (k, m), D in F.items():
    b = [D[i][0] for i in D if fase(i) == 0]
    for u in (10, 20):
        hi, lo = np.percentile(b, 100 - u), np.percentile(b, u)
        if k == 'tiros': continue
        for i, (x, t) in D.items():
            if x >= hi:
                ap(f'{k}: alto {u} % min {m} → {"Más" if k == "ocas" else "Menos"}', i, t, 'o' if k == 'ocas' else 'u')
                if m == 30 and k == 'ocas': ap(f'{k}: alto {u} % min {m} → 1.ª parte Más', i, t, 'o', clase='ht')
            if x <= lo:
                ap(f'{k}: bajo {u} % min {m} → {"Menos" if k == "ocas" else "Más"}', i, t, 'u' if k == 'ocas' else 'o')
                if m == 30 and k == 'ocas': ap(f'{k}: bajo {u} % min {m} → 1.ª parte Menos', i, t, 'u', clase='ht')
    for l in 'ou':
        x = []; y = []; md = []
        for i, (d, t) in D.items():
            if fase(i) == 2: continue
            z = precio(i, t, l)
            if z: x.append(d); y.append(z[1]); md.append(z[2])
        diag(f'{k} {m} → {"Más" if l == "o" else "Menos"}', x, y, md)
examen(A, ABRIR)
