"""Tenis en directo · F (precio): ¿cuenta el precio en directo quién ganó más puntos en el 1.er set? Cruza Match Charting Project con las compras
reales de Polymarket al acabar el 1.er set. Solo mide. Uso: python3 -I puntos_precio.py <dir_mcp> <dir.pkl> <salida.txt>"""
import sys, re, glob, math, pickle, unicodedata, os
sys.path[:0] = [os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tenis_fondo')]
import numpy as np, pandas as pd
from collections import defaultdict, Counter
from motor import compra, coste, st
D, PK, OUT = sys.argv[1:4]; LOG = open(OUT, 'w')
def P(*a): s = ' '.join(map(str, a)); print(s, flush=True); LOG.write(s + '\n')
nn = lambda s: ' '.join(re.sub(r'[^a-z]', ' ', unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower()).split())
lg = lambda p: math.log(p / (1 - p))
M = {}; hist = []
for sx in 'mw':
    m = pd.read_csv(glob.glob(f'{D}/*/charting-{sx}-matches.csv')[0], on_bad_lines='skip', low_memory=False); IN = {r.match_id: r for r in m.itertuples()}
    d = pd.read_csv(glob.glob(f'{D}/*/charting-{sx}-points-2020s.csv')[0], usecols=['match_id', 'Pt', 'Set1', 'Set2', 'Gm1', 'Gm2', 'PtWinner'], on_bad_lines='skip', low_memory=False)
    for c in ('Pt', 'Set1', 'Set2', 'Gm1', 'Gm2', 'PtWinner'): d[c] = pd.to_numeric(d[c], errors='coerce')
    d = d.dropna().sort_values(['match_id', 'Pt'])
    for mid, g in d.groupby('match_id', sort=False):
        r = IN.get(mid); a = g[['Set1', 'Set2', 'Gm1', 'Gm2', 'PtWinner']].values.astype(int); s = a[:, 0] + a[:, 1]
        if r is None or s.max() < 1: continue
        q = a[s == 0]; w = 1 if a[s == 1][0][0] == 1 else 2; k = 1 if w == 1 else -1; pg = k * int((q[:, 4] == 1).sum() - (q[:, 4] == 2).sum()); jg = k * int(q[-1][2] - q[-1][3]) + 1; tb = q[-1][2] == 6 and q[-1][3] == 6
        hist.append((jg, tb, pg)); M.setdefault((sx.upper().replace('W', 'F'), frozenset((nn(r[2]), nn(r[3])))), []).append((pd.Timestamp(str(r.Date)).timestamp() if str(r.Date).isdigit() else 0, nn(r[2]) if w == 1 else nn(r[3]), pg, jg, tb))
esp = defaultdict(list); [esp[(j, t)].append(p) for j, t, p in hist]; esp = {k: float(np.mean(v)) for k, v in esp.items()}
X, Y, F = [], [], []; c = Counter()
for o in pickle.load(open(PK, 'rb')):
    if o['dobles'] or not o['t1'] or o['gana'] is None: continue
    for t, w, pg, jg, tb in M.get((o['sexo'], frozenset(o['jug'])), ()):
        if abs(t + 43200 - o['ini']) > 1.6 * 86400: continue
        c['cruzados'] += 1; wi = o['t1'][1]
        if o['jug'][wi] != w: c['ganador del set no casa'] += 1; break
        ex = pg - esp[(jg, tb)]; a, b = compra(o['ops'], wi, o['t1'][0] + 1, o['t1'][0] + 6), compra(o['ops'], 1 - wi, o['t1'][0] + 1, o['t1'][0] + 6)
        if a: X.append([1, lg(a[1]), ex / 10]); Y.append(float(o['gana'] == wi))
        F.append((ex, pg, a and a[1], b and b[1], float(o['gana'] == wi))); break
P(dict(c), 'con precio', len(Y)); X, Y = np.array(X), np.array(Y); b = np.zeros(3)
for _ in range(30): p = 1 / (1 + np.exp(-X @ b)); H = (X.T * (p * (1 - p))) @ X + .01 * np.eye(3); b += np.linalg.solve(H, X.T @ (Y - p) - .01 * b)
P('Resultado ~ precio + puntos de más de lo que dice el marcador /10: coef', b.round(3), 'z', (b / np.sqrt(np.diag(np.linalg.inv(H)))).round(2))
# lo que mueve el precio: precio ~ previo no hace falta; se mide la compra directa
for u in (2, 4, 6):
    x = [float(y) / coste(a) - 1 for ex, pg, a, b_, y in F if a and ex >= u]; z = [(1 - y) / coste(b_) - 1 for ex, pg, a, b_, y in F if b_ and ex <= -u]
    P(f'  ≥{u} puntos: el ganador del set dominó más → él', 'n %d ROI %+.1f %% z %+.2f' % st(x), '| dominó menos → el otro', 'n %d ROI %+.1f %% z %+.2f' % st(z))
z = [(1 - y) / coste(b_) - 1 for ex, pg, a, b_, y in F if b_ and pg < 0]; P('  perdió el set con más puntos → él', 'n %d ROI %+.1f %% z %+.2f' % st(z))
