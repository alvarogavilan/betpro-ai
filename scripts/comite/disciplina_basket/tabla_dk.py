"""Pares Más/Menos de jugador de ESPN (ESPN BET / DraftKings): tabla_dk.py <salida.parquet> <discb__props_*.jsonl.gz...>
En cada par la 1.ª fila es Más y la 2.ª Menos cuando ESPN no marca el lado; se comprueba con los «Milestones» (20+ = Más 19,5)."""
import sys, gzip, json, collections, pandas as pd
M = {'Total Points': 'pts', 'Total Rebounds': 'reb', 'Total Assists': 'ast', 'Total 3-Point Field Goals': 'tpm', 'Total Points, Rebounds, and Assists': 'pra', 'Total Points and Rebounds': 'pr', 'Total Points and Assists': 'pa', 'Total Assists and Rebounds': 'ra', 'Total Steals': 'stl', 'Total Blocks': 'blk'}
N = {'Points Milestones': 'pts', 'Rebounds Milestones': 'reb', 'Assists Milestones': 'ast'}; R, st, ck = [], collections.Counter(), collections.Counter()
for f in sys.argv[2:]:
    for l in gzip.open(f, 'rt'):
        r = json.loads(l)
        for h, ps in r['props'].items():
            g, mi = collections.OrderedDict(), {}
            for x in ps:
                if x[0] in M and x[1] and x[1][0] != 'e': g.setdefault((M[x[0]], x[1]), []).append(x)
                elif x[0] in N and isinstance(x[6], str) and x[6].endswith('+'): mi[N[x[0]], x[1], float(x[6][:-1]) - .5] = x[5]
            for (c, j), v in g.items():
                k = 0
                while k + 1 < len(v):
                    a, b = v[k], v[k + 1]
                    if a[4] and a[4] == b[4]: st['mismo lado'] += 1; k += 1; continue
                    if a[4] == 'u' or b[4] == 'o': a, b = b, a
                    k += 2
                    o = (a[3], a[2], b[2]) if a[3] == b[3] else (None,) * 3; u = (a[6], a[5], b[5]) if a[6] == b[6] else (None,) * 3
                    y = mi.get((c, j, u[0]))
                    if y and u[1] and u[2] and abs(u[1] - u[2]) > .08: ck['Más primero' if abs(y - u[1]) < abs(y - u[2]) else 'Menos primero', a[4] or '?'] += 1
                    R.append((r['e'], r['t'], h, c, j) + o + u + ((a[7] or '9') <= r['t'],))
R = pd.DataFrame(R, columns='id t casa c j lo oo ou lc co cu pre'.split())
for x in ('id', 'j'): R[x] = R[x].astype('int64')
for x in 'lo oo ou lc co cu'.split(): R[x] = pd.to_numeric(R[x], errors='coerce')
for a, b in (('oo', 'ou'), ('co', 'cu')): m = 1 / R[a] + 1 / R[b] - 1; R.loc[~m.between(.01, .2), [a, b]] = None
R.to_parquet(sys.argv[1]); print(len(R), st, ck); print(R.groupby([R.t.str[:7], 'casa']).agg(n=('id', 'size'), g=('id', 'nunique'), ap=('oo', 'count'), ci=('co', 'count'), pre=('pre', 'mean')).to_string())
