"""NHL. Uso: python3 nhl.py <dir datos> [abrir]"""
import sys, re
import numpy as np
from datetime import timedelta, timezone
from collections import defaultdict, Counter
from sklearn.linear_model import LogisticRegression
from comun import *
S = sys.argv[1]; ABRIR = 'abrir' in sys.argv
K = Kalshi(S + '/dsuc__kal_nhl_*.jsonl.gz'); MES = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split()
G = {r['id']: r for r in lee(S + '/dsuc__nhl_*.jsonl.gz') if r.get('x') and r['p']}
G = dict(sorted(G.items(), key=lambda x: x[1]['t']))
ALT = {'TB': ('TB', 'TBL'), 'NJ': ('NJ', 'NJD'), 'SJ': ('SJ', 'SJS'), 'LA': ('LA', 'LAK'), 'UTAH': ('UTA', 'UTAH'), 'MTL': ('MTL', 'MON'), 'WSH': ('WSH', 'WAS')}
a_ = lambda x: ALT.get(x, (x,))
J = {}
for i, r in G.items():
    et = datetime.fromtimestamp(ts(r['t']), timezone.utc) - timedelta(hours=5); f = f'{et:%y}{MES[et.month - 1]}{et:%d}'
    for a in a_(r['eq']['away']['ab']):
        for h in a_(r['eq']['home']['ab']):
            if f + a + h in K.m: J[i] = f + a + h
gol = lambda r: int(r['eq']['home']['p']) + int(r['eq']['away']['p'])
ok = [m[2] == (gol(G[i]) > m[0]) for i, j in J.items() for m in K.m[j]['TOTAL']]
malos = {i for i, j in J.items() if any(m[2] != (gol(G[i]) > m[0]) for m in K.m[j]['TOTAL'])}
print('partidos', len(G), 'Kalshi', len(K.m), 'casados', len(J), 'con total', sum(bool(K.m[j]['TOTAL']) for j in J.values()), 'cuadran', np.mean(ok), 'malos', len(malos))
for i in malos: J.pop(i)
c1, c2 = cortes([G[i]['t'] for i in J if K.m[J[i]]['TOTAL']]); print('cortes', c1, c2); fase = lambda t: 0 if t < c1 else 1 if t < c2 else 2
A = defaultdict(list)


def ap(v, i, t, clase, si, eq=None):
    if i not in J or not t: return
    q = K.compra(J[i], clase, t, si, None if clase == 'TOTAL' else (lambda m: m[1] in a_(eq)))
    if q: A[v].append((fase(G[i]['t']), *q, i))


seg = lambda s: int(s.split(':')[0]) * 60 + int(s.split(':')[1])
TP = ['wrist', 'snap', 'slap', 'backhand', 'tip-in', 'deflected', 'wrap-around']
def xf(x):
    d = np.hypot(89 - abs(x[5]), x[6]); an = np.degrees(np.arctan2(abs(x[6]), max(89 - abs(x[5]), 1))); return [d, d * d / 1000, an, an * an / 1000] + [x[7] == q for q in TP]
X = []; Y = []
for r in G.values():
    if r['t'] < c1:
        for x in r['x']:
            if x[2] in ('goal', 'shot-on-goal', 'missed-shot') and None not in x[5:7] and x[8]: X.append(xf(x)); Y.append(x[2] == 'goal')
mo = LogisticRegression(max_iter=3000).fit(np.array(X, float), Y); print('tiros', len(X), 'goles', np.mean(Y).round(3))
F = defaultdict(dict)
for i, r in G.items():
    W = [(x[1], seg(x[2]), ts(x[0]), x[3], x[4], x[5]) for x in r['p'] if x[0] and x[2] and ':' in x[2]]
    def hora(per, s):
        d = [(abs(w[1] - s), w) for w in W if w[0] == per]; return min(d, key=lambda q: q[0])[1][2] if d else None
    finp = {w[0]: w[2] for w in W if w[5] == 'Period End'}
    por = {}; pen = 0; xg = 0; g = 0; hecho = False
    sh = [x for x in r['x'] if x[2] in ('goal', 'shot-on-goal', 'missed-shot') and x[0] <= 3 and None not in x[5:7]]
    pr = iter(mo.predict_proba(np.array([xf(x) for x in sh], float))[:, 1]) if sh else iter(())
    por_per = {1: [0, 0], 2: [0, 0], 3: [0, 0]}
    for x in sh:
        p = next(pr)
        if x[8]: por_per[x[0]][0] += p
        por_per[x[0]][1] += x[2] == 'goal'
        if x[8]:
            de = r['na'] if x[4] == r['nh'] else r['nh']
            if por.setdefault(de, x[8]) != x[8] and not hecho:
                hecho = True; t = hora(x[0], seg(x[1])); at = r['eq']['home' if x[4] == r['nh'] else 'away']['ab']
                ap('G portero cambiado → T Más', i, t, 'TOTAL', True); ap('G portero cambiado → G en contra', i, t, 'GAME', True, at)
                if x[0] <= 2: ap('G portero cambiado en los 2 primeros periodos → T Más', i, t, 'TOTAL', True)
    pen = sum(1 for x in r['x'] if x[2] == 'penalty' and x[0] == 1 and x[9] == 2)
    if finp.get(1): F['pen', 1][i] = (pen, finp[1])
    for m in (1, 2):
        if finp.get(m): F['xg', m][i] = (sum(por_per[k][0] - por_per[k][1] for k in range(1, m + 1)), finp[m])
    for q in (900, 960, 1020):
        w = [z for z in W if z[0] == 3 and z[1] <= q]; t = hora(3, q)
        if w and t:
            d = abs((w[-1][3] or 0) - (w[-1][4] or 0))
            if d in (1, 2): ap(f'E a falta de {20 - q // 60} min, diferencia {d} → T Más', i, t, 'TOTAL', True); ap(f'E a falta de {20 - q // 60} min, diferencia {d} → T Menos', i, t, 'TOTAL', False)
for m in (1, 2):
    D = F['xg', m]; b = [D[i][0] for i in D if G[i]['t'] < c1]
    for u in (10, 20):
        hi, lo = np.percentile(b, 100 - u), np.percentile(b, u)
        for i, (x, t) in D.items():
            if x >= hi: ap(f'X ocasiones sin gol, {u} % más alto tras P{m} → T Más', i, t, 'TOTAL', True)
            if x <= lo: ap(f'X goles sin ocasiones, {u} % tras P{m} → T Menos', i, t, 'TOTAL', False)
for i, (n, t) in F['pen', 1].items():
    if n >= 5: ap('F ≥5 menores en el P1 → T Más', i, t, 'TOTAL', True)
    if n == 0: ap('F 0 menores en el P1 → T Menos', i, t, 'TOTAL', False)
    if n <= 1: ap('F ≤1 menores en el P1 → T Menos', i, t, 'TOTAL', False)
for k, D in F.items():
    x = []; y = []; md = []
    for i, (d, t) in D.items():
        if i not in J or fase(G[i]['t']) == 2: continue
        z = K.compra(J[i], 'TOTAL', t, True)
        if z: x.append(d); y.append(z[1]); md.append(z[2])
    diag(f'{k} → Más', x, y, md)
examen(A, ABRIR)
