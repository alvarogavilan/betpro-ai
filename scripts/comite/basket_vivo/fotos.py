"""Kalshi por minuto → fotos (bid/ask de todas las líneas) en momentos del partido. Une el mercado con el partido de ESPN por fecha y siglas.
Uso: python3 -I fotos.py <h_X.pkl> <T minutos> <salida.pkl> <ficheros bvivo…>. El precio es el de la primera vela que cierra ≥ retraso segundos después de la jugada (60-120 s)."""
import sys, gzip, json, re, collections, pickle
import numpy as np, pandas as pd
H = pd.read_pickle(sys.argv[1]).drop_duplicates('id').set_index('id'); T = int(sys.argv[2]); OUT = sys.argv[3]; FS = sys.argv[4:]
MES = dict(JAN=1, FEB=2, MAR=3, APR=4, MAY=5, JUN=6, JUL=7, AUG=8, SEP=9, OCT=10, NOV=11, DEC=12)
E = collections.defaultdict(list)
for f in FS:
    for l in gzip.open(f, 'rt'):
        r = json.loads(l)
        if r.get('m'): E[r['k'].rsplit('-', 1)[0]].append((r['L'], r['y'], r['m'], r['k'].rsplit('-', 1)[1]))
print('eventos', len(E), 'mercados', sum(map(len, E.values())))
P = {}
for ev in E:
    m = re.match(r'(\d\d)([A-Z]{3})(\d\d)(\d{4})?([A-Z0-9]+)$', ev.split('-')[1]); P[ev] = (pd.Timestamp(2000 + int(m[1]), MES[m[2]], int(m[3])), m[5]) if m else None
D = collections.defaultdict(list)
for i, r in H.iterrows(): D[pd.Timestamp(str(r.f)[:10])].append((i, str(r.aa).upper(), str(r.ha).upper()))
def lim(ev):   # acotación del total final por la liquidación, y última vela
    y = [(L, float(v)) for L, v, _, _ in E[ev] if v not in (None, 'yes', 'no', '') ] + [(L, float(v == 'yes')) for L, v, _, _ in E[ev] if v in ('yes', 'no')]; y = [a for a in y if a[0] is not None]
    return max([L for L, v in y if v == 1], default=0), min([L for L, v in y if v == 0], default=999), max(m[-1][0] for _, _, m, _ in E[ev]), min(m[0][0] for _, _, m, _ in E[ev])
TOTAL = 'TOTAL' in FS[0]; UN = {}; voto = collections.Counter(); usado = set()
def compat(ev, i):
    a, b, u, p = lim(ev); r = H.loc[i]; ok = p <= r.fin and u >= r.ini
    return ok and (not TOTAL or '1H' in ev or '2H' in ev or a < r.ph + r.pa < b)
for ev, p in P.items():
    if not p: continue
    for i, a, h in D.get(p[0], []):
        if p[1] in (a + h, h + a) and compat(ev, i): UN[ev] = i; usado.add((ev.split('-')[0], i)); break
n1 = len(UN); AL = collections.defaultdict(collections.Counter)
for vuelta in range(4):   # aprende siglas distintas: una de las dos coincide o las dos ya aprendidas, y el resultado cuadra
    for ev, p in P.items():
        if not p or ev in UN: continue
        c = []
        for i, a, h in D.get(p[0], []):
            if (ev.split('-')[0], i) in usado or not compat(ev, i): continue
            A = {a} | {x for x, n in AL[a].items() if n >= 2}; B = {h} | {x for x, n in AL[h].items() if n >= 2}; s = p[1]; g = 0
            for x in A:
                if s.startswith(x) and len(s) - len(x) >= 2: g = max(g, 2 if s[len(x):] in B else 1); 
            for x in B:
                if s.endswith(x) and len(s) - len(x) >= 2: g = max(g, 2 if s[:-len(x)] in A else 1)
            if g: c.append((g, i, a, h))
        c.sort(reverse=True)
        if c and (len(c) == 1 or c[0][0] > c[1][0]):
            g, i, a, h = c[0]; s = p[1]
            if g == 2: UN[ev] = i; usado.add((ev.split('-')[0], i))
            else:
                if s.startswith(a): AL[h][s[len(a):]] += 1
                elif s.endswith(h): AL[a][s[:-len(h)]] += 1
    print('vuelta', vuelta, 'unidos', len(UN))
print('unidos', len(UN), 'exactos', n1, 'sin unir, ejemplos', [ev for ev in P if ev not in UN][:12])
MIN = [4, 8, 10, 12, 16, 20, 24, 28, 30, 32, 35, 36, 37, 38, 39] if T == 40 else [6, 12, 18, 24, 30, 36, 40, 42, 44, 45, 46, 47]
R = []
for ev, i in UN.items():
    r = H.loc[i]; W = np.asarray(r.W, float); ms = sorted(E[ev], key=lambda z: (z[3][:3], z[0] or 0)); S = [(np.array([v[0] for v in m]), np.array([[np.nan if v[1] is None else v[1], np.nan if v[2] is None else v[2]] for v in m], float)) for _, _, m, _ in ms]
    Ls = np.array([z[0] if z[0] is not None else np.nan for z in ms], float); eq = [re.sub(r'\d+$', '', z[3]) for z in ms]; Y = np.array([1. if z[1] == 'yes' else 0. if z[1] == 'no' else float(z[1] or 'nan') for z in ms])
    for k in [0] + MIN:
        t = r.ini - 60 if k == 0 else W[k - 1]
        if t != t: continue
        for ret in ((0,) if k == 0 else (60, 180, 300, 600) if k == T // 2 else (60, 120)):
            q = np.full((len(S), 2), np.nan); lim_ = -(-(t + ret) // 60) * 60
            for j, (ts, v) in enumerate(S):
                a = np.searchsorted(ts, lim_, side='right') - 1
                if a >= 0: q[j] = v[a]
            R.append((ev, i, k, ret, t, Ls, q, Y, eq))
pickle.dump(R, open(OUT, 'wb')); print('fotos', len(R))
