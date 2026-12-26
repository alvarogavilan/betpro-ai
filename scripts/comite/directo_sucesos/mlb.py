"""MLB. Uso: python3 mlb.py <dir datos> [abrir]"""
import sys
from collections import defaultdict
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import Ridge
from comun import *
S = sys.argv[1]; ABRIR = 'abrir' in sys.argv
REC = {'FF', 'SI', 'FC'}; ADJ = {'AZ': 'ARI', 'ATH': 'ATH', 'CWS': 'CWS'}
K = Kalshi(S + '/dsuc__kal_mlb_*.jsonl.gz')
G = {}
for r in lee(S + '/dsuc__mlb_[0-9].jsonl.gz'):
    if r['est'] in ('Final', 'Completed Early', 'Game Over') and len(r['p']) > 40: G[r['id']] = r
G = dict(sorted(G.items(), key=lambda x: x[1]['t']))
# ---- partido de Kalshi: fecha local + equipos + hora
porkey = defaultdict(list)
import re
for j in K.m:
    m = re.match(r'(\d\d[A-Z]{3}\d\d)(\d{4})?([A-Z]+?)(G?\d)?$', j); porkey[(m[1], m[3])].append((j, m[2]))
MES = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split()
from datetime import timedelta, timezone
ALT = {'AZ': ('AZ', 'ARI'), 'ATH': ('ATH', 'OAK'), 'CWS': ('CWS', 'CHW'), 'WSH': ('WSH', 'WAS'), 'TB': ('TB', 'TBR'), 'KC': ('KC', 'KCR'), 'SD': ('SD', 'SDP'), 'SF': ('SF', 'SFG')}
J = {}; malos = 0
for i, r in G.items():
    et = datetime.fromtimestamp(ts(r['t']), timezone.utc) - timedelta(hours=4); f = f'{et:%y}{MES[et.month - 1]}{et:%d}'; c = []
    for a in ALT.get(r['a'], (r['a'],)):
        for h in ALT.get(r['h'], (r['h'],)): c += porkey.get((f, a + h), [])
    if len(c) > 1: c = [x for x in c if x[1] and abs(int(x[1][:2]) * 60 + int(x[1][2:]) - et.hour * 60 - et.minute) <= 45]
    if len(c) == 1: J[i] = c[0][0]
tot = lambda r: sum(r['fin'])
ok = [(m[2] == (tot(G[i]) > m[0])) for i, j in J.items() for m in K.m[j]['TOTAL']]
malos = {i for i, j in J.items() if any(m[2] != (tot(G[i]) > m[0]) for m in K.m[j]['TOTAL'])}
print('partidos', len(G), 'con Kalshi', len(K.m), 'casados', len(J), 'con total', sum(bool(K.m[j]['TOTAL']) for j in J.values()), 'mercados que cuadran', np.mean(ok), 'partidos malos', len(malos))
for i in malos: J.pop(i)
c1, c2 = cortes([G[i]['t'] for i in J if K.m[J[i]]['TOTAL']]); print('cortes', c1, c2); fase = lambda t: 0 if t < c1 else 1 if t < c2 else 2
A = defaultdict(list)


def ap(v, i, t, clase, si, eq=None):
    if i not in J: return
    fl = None if clase == 'TOTAL' else (lambda m: m[1] in ALT.get(eq, (eq,)))
    q = K.compra(J[i], clase, t, si, fl)
    if q: A[v].append((fase(G[i]['t']), *q, i))


# ---- modelos con ENTRENO (y todo lo anterior a c1)
CA = {'B': 0, '*B': 0, 'C': 1}; X = []; Y = []
def zona(e, bat): return [e[4], (e[5] - e[7]) / max(e[6] - e[7], .5), bat == 'L'] if None not in (e[4], e[5], e[6], e[7]) else None
PESO = dict(walk=.69, intent_walk=.69, hit_by_pitch=.72, single=.89, double=1.27, triple=1.62, home_run=2.1)
def tipo(p):
    """fila de la jugada: [K, BB/HBP, contacto por velocidad × ángulo (6 × 6)], sin mirar si fue hit"""
    x = np.zeros(38); ev = p[4] or ''
    if 'strikeout' in ev: x[0] = 1
    elif ev in ('walk', 'intent_walk', 'hit_by_pitch', 'catcher_interf'): x[1] = 1
    else:
        q = [e for e in p[10] if e[0] == 'P' and e[9]]
        if q: x[2 + 6 * int(np.digitize(q[-1][9], (80, 88, 95, 100, 105))) + int(np.digitize(q[-1][10] or 0, (0, 8, 20, 32, 45)))] = 1
    return x
VS, VN = np.zeros(38), np.zeros(38)
for i, r in G.items():
    r['ini'] = defaultdict(lambda: [np.zeros(38), 0, 0, 0]); pa = ph = 0      # por media entrada: contacto, carreras, fin, exceso de strikes
    for p in r['p']:
        q = r['ini'][(p[0], p[1])]; q0 = tipo(p); q[0] += q0; a, h = p[5] or pa, p[6] or ph; q[1] += a + h - pa - ph; pa, ph = max(a, pa), max(h, ph); q[2] = ts(p[8]) or q[2]
        if r['t'] < c1:
            VS += q0 * PESO.get(p[4], 0); VN += q0
            for e in p[10]:
                if e[0] == 'P' and e[8] in CA:
                    z = zona(e, p[3])
                    if z: X.append(z); Y.append(CA[e[8]])
VAL = VS / np.maximum(VN, 1)          # valor medio de cada tipo de contacto (ENTRENO)
acum = lambda r, m: (sum(float(r['ini'][n, x][0] @ VAL) for n in range(1, m + 1) for x in (0, 1)), sum(r['ini'][n, x][1] for n in range(1, m + 1) for x in (0, 1)))
MC = {}
for m in (3, 5):
    q = np.array([acum(r, m) for r in G.values() if r['t'] < c1]); MC[m] = np.polyfit(q[:, 0], q[:, 1], 1); print(f'carreras tras {m} entradas = {MC[m].round(2)} · corr {np.corrcoef(q.T)[0, 1]:.2f}')
k = np.random.default_rng(1).permutation(len(X))[:400000]; mz = HistGradientBoostingClassifier(max_iter=150).fit(np.array(X, float)[k], np.array(Y)[k])
print('zona: cantados', len(X), 'acierto', mz.score(np.array(X, float)[k[:50000]], np.array(Y)[k[:50000]])); X = Y = None
Z = []; W = []
for i, r in G.items():
    for p in r['p']:
        if p[0] > 3: break
        for e in p[10]:
            if e[0] == 'P' and e[8] in CA:
                z = zona(e, p[3])
                if z: Z.append(z); W.append((i, p[0], CA[e[8]]))
pr = mz.predict_proba(np.array(Z, float))[:, 1]; EX = defaultdict(float)
for (i, n, y), q in zip(W, pr):
    for m in (2, 3):
        if n <= m: EX[i, m] += y - q
# ---- señales por partido
F = defaultdict(dict); hist = defaultdict(list)
for i, r in G.items():
    P = r['p']; sp = {}; vel = defaultdict(lambda: defaultdict(list)); lz = defaultdict(int); fin = {}
    for p in P:
        sp.setdefault(p[1], p[2])
        for e in p[10]:
            if e[0] == 'P':
                if e[2] in REC and e[3] and p[2] == sp[p[1]]: vel[p[1]][p[0]].append(e[3])
                if p[2] == sp[p[1]] and p[0] <= 3: lz[p[1]] += 1
        fin[(p[0], p[1])] = ts(p[8])
    for top, pit in sp.items():
        eq, riv = (r['h'], r['a']) if top else (r['a'], r['h'])       # el abridor local lanza en la parte alta
        for ent in (1, 2):
            v = [x for n in range(1, ent + 1) for x in vel[top].get(n, [])]; h = [x for s, x in hist[pit, ent] if s == r['t'][:4]][-10:]
            if len(v) >= 5 * ent - 1 and len(h) >= 3 and fin.get((ent, top)):
                d = np.mean(v) - np.mean(h); F['vel', ent][i, top] = (d, fin[ent, top])
                for u in (1.0, 1.5, 2.0):
                    if d <= -u: ap(f'V abridor −{u} mph tras {ent} ent. → T Más', i, fin[ent, top], 'TOTAL', True); ap(f'V abridor −{u} mph tras {ent} ent. → G en contra', i, fin[ent, top], 'GAME', True, riv)
                if d >= 1: ap(f'V abridor +1,0 mph tras {ent} ent. → T Menos', i, fin[ent, top], 'TOTAL', False); ap(f'V abridor +1,0 mph tras {ent} ent. → G a favor', i, fin[ent, top], 'GAME', True, eq)
        # abridor cambiado pronto
        n = sum(1 for p in P if p[1] == top and p[2] == pit for e in p[10] if e[0] == 'P'); q = [p for p in P if p[1] == top and p[2] != pit]
        if q and (q[0][0] <= 2 or (q[0][0] == 3)):
            t = ts(q[0][7])
            if n >= 1:
                ap('S abridor fuera antes de acabar la 3.ª → T Más', i, t, 'TOTAL', True); ap('S abridor fuera antes de acabar la 3.ª → G en contra', i, t, 'GAME', True, riv)
                if n <= 45 and len(hist[pit, 1]) >= 3: ap('S2 y ≤45 lanzamientos (abridor de verdad) → T Más', i, t, 'TOTAL', True); ap('S2 y ≤45 lanzamientos (abridor de verdad) → G en contra', i, t, 'GAME', True, riv)
    for top, pit in sp.items():
        for ent in (1, 2):
            v = [x for n in range(1, ent + 1) for x in vel[top].get(n, [])]
            if len(v) >= 5 * ent - 1: hist[pit, ent].append((r['t'][:4], np.mean(v)))
    for m in (2, 3):
        if fin.get((m, 0)): F['zona', m][i] = (EX[i, m], fin[m, 0])
    for m in (3, 5):
        if fin.get((m, 0)):
            q = acum(r, m); F['cont', m][i] = (np.polyval(MC[m], q[0]) - q[1], fin[m, 0])
    if fin.get((3, 0)): F['lanz', 3][i] = (lz[0] + lz[1], fin[3, 0])
    T = [(ts(e[1]), p[0]) for p in P for e in p[10] if e[0] == 'P' and e[1]]
    for (a, _), (b, n) in zip(T, T[1:]):
        if b - a >= 1500 and n <= 7: ap('L parón ≥25 min → T Más', i, b, 'TOTAL', True); ap('L parón ≥25 min → T Menos', i, b, 'TOTAL', False); break
NOM = dict(zona='Z zona ancha', cont='C contacto con poco premio', lanz='P lanzamientos')
for (q, m), D in F.items():
    if q == 'vel': continue
    base = np.array([D[i][0] for i in D if i in J and G[i]['t'] < c1])
    for u in (10, 20):
        hi, lo = np.percentile(base, 100 - u), np.percentile(base, u)
        for i, (x, t) in D.items():
            mas = q != 'zona'
            if x >= hi: ap(f'{NOM[q]}: alto {u} % tras {m} ent. → T {"Más" if mas else "Menos"}', i, t, 'TOTAL', mas)
            if x <= lo: ap(f'{NOM[q]}: bajo {u} % tras {m} ent. → T {"Menos" if mas else "Más"}', i, t, 'TOTAL', not mas)
for (q, m), D in F.items():
    x = []; y = []; md = []
    for i, (d, t) in D.items():
        g = i[0] if q == 'vel' else i
        if g not in J or fase(G[g]['t']) == 2: continue
        z = K.compra(J[g], 'TOTAL', t, True)
        if z: x.append(d); y.append(z[1]); md.append(z[2])
    diag(f'{q} {m} → Más', x, y, md)
examen(A, ABRIR)
