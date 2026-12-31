"""F. NHL en directo: superioridad larga y compra real en Kalshi 1 minuto despues. Uso: python3 f_nhl_vivo.py"""
import sys, os, gzip, json, bisect; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ev import *
D0 = '/home/user/ag_datos/ola2_disciplina_otros/'; ts = lambda s: pd.Timestamp(s).timestamp()
AB = {'NJ': 'NJD', 'SJ': 'SJS', 'TB': 'TBL', 'LA': 'LAK', 'UTAH': 'UTA', 'MON': 'MTL'}
P = {}
for l in gzip.open(D0 + 'arb__nhl_arbitros.jsonl.gz', 'rt'):
    g = json.loads(l)
    if g['fecha'] >= '2025-10-01': P[(g['fecha'], g['h'], g['a'])] = g
K = {}
for f in ('0', '1'):
    for l in gzip.open(D0 + f'dsuc__kal_nhl_{f}.jsonl.gz', 'rt'):
        j = json.loads(l); K.setdefault(j['e'].split('-')[1], []).append(j)
seg = lambda x: int(x.split(':')[0]) * 60 + int(x.split(':')[1])
def precio(v, t):  # ultima vela cerrada a t (v = ts, compra, venta); la compra del «No» es 100 - bid
    i = bisect.bisect_right([x[0] for x in v], t) - 1; return v[i] if i >= 0 and t - v[i][0] < 1200 else None
com = lambda p: .07 * p * (1 - p)
B = []; vis = casa = 0; ef = []
for l in gzip.open(D0 + 'dsuc__nhl_0.jsonl.gz', 'rt'):
    j = json.loads(l); h, a = [AB.get(j['eq'][x]['ab'], j['eq'][x]['ab']) for x in ('home', 'away')]; dia = pd.Timestamp(j['t']).tz_convert('America/New_York'); g = P.get((dia.strftime('%Y-%m-%d'), h, a)); vis += 1
    if not g or not j['p']: continue
    casa += 1; rel = {}
    for p in j['p']:
        if p[0] and p[2]: rel.setdefault((p[1], seg(p[2])), ts(p[0]))
    pen = g['pen']; gol = [(x[0], seg(x[1]), x[2]) for x in g['goles']]; by = {}
    for p in pen:
        if p[0] <= 3 and p[4]: by.setdefault((p[0], seg(p[1])), []).append(p)
    act = []
    for (per, s), q in sorted(by.items()):
        abs_ = (per - 1) * 1200 + s; m = {g['h']: 0, g['a']: 0}
        for p in q:
            if p[3] in ('MIN', 'BEN', 'MAJ', 'MAT') and p[2] in m: m[p[2]] += min(p[4], 5) if p[3] in ('MAJ', 'MAT') else p[4]
        net = m[g['h']] - m[g['a']]; cul = g['h'] if net > 0 else g['a']; riv = g['a'] if net > 0 else g['h']
        may = any(p[3] in ('MAJ', 'MAT') and p[2] == cul for p in q) and abs(net) >= 4 and not all('fight' in str(p[5]) for p in q if p[3] == 'MAJ')
        act = [x for x in act if x[0] > abs_]; dos = (any(x[1] == cul for x in act) and abs(net) >= 2) or (abs(net) == 4 and not may)
        tipo = 'F1' if may else 'F2' if dos else None
        if net: act.append((abs_ + abs(net) * 60, cul))
        if tipo and abs_ < 3400:
            t = rel.get((per, s)) or next((rel[k] for k in sorted(rel) if k[0] == per and k[1] >= s), None)
            ngol = sum(1 for x in gol if (x[0] - 1) * 1200 + x[1] > abs_ and x[0] <= 3); g10 = sum(1 for x in gol if abs_ < (x[0] - 1) * 1200 + x[1] <= abs_ + 300)
            ef.append((tipo, g10)); 
            if not t: continue
            kd = dia.strftime('%y%b%d').upper(); m1 = [x for k, v in K.items() if k.startswith(kd) for x in v if k.endswith(tuple(u + w for u in {j['eq']['away']['ab'], a} for w in {j['eq']['home']['ab'], h}))]
            cand = [(abs(50 - (p[1] + p[2]) / 2), p[2] / 100, x['r'] == 'yes') for x in m1 if x['k'].startswith('KXNHLTOTAL') for p in [precio(x['v'], t + 60)] if p and p[2] and p[1] and 5 < p[2] < 96]
            if cand: _, q_, r = min(cand); B.append((f'{tipo} Más', dia, q_, r))
            for x in m1:
                if x['k'].startswith('KXNHLGAME') and AB.get(x['k'].split('-')[-1], x['k'].split('-')[-1]) == riv:
                    p = precio(x['v'], t + 60)
                    if p and p[1] and 5 < p[2] < 96: B.append((f'{tipo} ganador con ventaja', dia, p[2] / 100, x['r'] == 'yes'))
print('partidos', vis, 'casados', casa); ef = pd.DataFrame(ef, columns=['t', 'g']); print('goles en los 5 minutos siguientes', ef.groupby('t').g.agg(['size', 'mean']).round(2).to_dict('index'), '(lo normal ≈ 0,5)')
B = pd.DataFrame(B, columns=['r', 't', 'p', 'w']); B['t'] = pd.to_datetime(B.t, utc=True); B['g'] = (B.w - B.p - com(B.p)) / (B.p + com(B.p)); C = [('2025-10-01', '2026-01-01'), ('2026-01-01', '2026-07-01'), ('2026-07-01', '2027-01-01')]
print(B.groupby('r').agg(n=('p', 'size'), precio=('p', 'mean'), acierto=('w', 'mean')).round(3).to_string() if 0 else '')
for r, x in B.groupby('r'): fase(r, x.g, x.t, C)
