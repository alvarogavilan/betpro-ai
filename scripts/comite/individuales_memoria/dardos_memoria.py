"""Dardos (Kalshi, ask real): D1 memoria de cada jugador contra el precio · D2 favorito según franja del día (sesión) y día de la semana. Uso: python3 -I dardos_memoria.py <dir individuales-datos>"""
import sys, os, json, gzip, re, collections, calendar
from datetime import datetime
from zoneinfo import ZoneInfo
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base import *
MES = {m: i + 1 for i, m in enumerate('JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split())}; NY = ZoneInfo('America/New_York'); co = lambda p: p + .07 * p * (1 - p); P = collections.defaultdict(list)
for l in gzip.open(f'{sys.argv[1]}/k_KXDARTSMATCH.jsonl.gz', 'rt'): m = json.loads(l); P[m['event_ticker']].append(m)
F = []
for ev, ms in P.items():
    m = re.match(r'[A-Z]+-(\d\d)([A-Z]{3})(\d\d)(\d\d)(\d\d)', ev)
    if not m or len(ms) != 2 or {x['result'] for x in ms} != {'yes', 'no'}: continue
    t = datetime(2000 + int(m[1]), MES[m[2]], int(m[3]), int(m[4]) % 24, int(m[5]), tzinfo=NY).timestamp(); ms.sort(key=lambda x: x['ticker']); q = []
    for x in ms:
        v = [c for c in x['c'] or [] if t - 6 * 3600 < c[0] <= t - 1200 and c[1] is not None and c[2] is not None and 0 < c[2] - c[1] <= .10]; q.append(v[-1][1:3] if v else None)
    if not any(q): continue
    ask = [q[k][1] if q[k] else 1 - q[1 - k][0] for k in (0, 1)]; ask = [min(ask[k], 1 - q[1 - k][0]) if q[1 - k] else ask[k] for k in (0, 1)]; p = (q[0][0] + q[0][1]) / 2 if q[0] else 1 - (q[1][0] + q[1][1]) / 2
    z = datetime.fromtimestamp(t, ZoneInfo('Europe/London')); F.append(dict(d=z.strftime('%Y-%m-%d'), ev=ev, a=ms[0]['yes_sub_title'], b=ms[1]['yes_sub_title'], y=float(ms[0]['result'] == 'yes'), p=p, c=[co(a) if .05 <= a <= .95 else None for a in ask], h=z.hour // 6, w=z.weekday()))
F.sort(key=lambda x: (x['d'], x['ev'])); E = Estudio('Dardos', cortes([x['d'] for x in F])); print('partidos con horquilla ≤0,10:', len(F)); ap = lambda x, k, c: (x['d'], x['ev'], x['c'][k], float((x['y'] == 1) == (k == 0)), c)
H = collections.defaultdict(list); M = []; i = 0
while i < len(F):
    j = i
    while j < len(F) and F[j]['d'] == F[i]['d']: m = [sum(H[z]) / (len(H[z]) + 20) if len(H[z]) >= 5 else None for z in (F[j]['a'], F[j]['b'])]; M.append(None if None in m else m[0] - m[1]); j += 1
    for q in range(i, j): x = F[q]; H[x['a']].append(x['y'] - x['p']); H[x['b']].append(x['p'] - x['y'])
    i = j
for u in (.03, .06):
    for s, n in ((1, ''), (-1, ' · CONTRA')): E.add('D1 jugador' + n, f'dif de memoria ≥{u}', [ap(x, 0 if m * s > 0 else 1, x['a']) for x, m in zip(F, M) if m is not None and abs(m) >= u])
fv = lambda x: int(x['p'] < .5)
for n, c in (('franja del día', lambda x: x['h']), ('día de la semana', lambda x: x['w'])):
    me = memoria(F, c, lambda x: (x['y'] - x['p']) * (1 if fv(x) == 0 else -1))
    for u in (.03, .06):
        for s, k in ((1, ''), (-1, ' · CONTRA')): E.add(f'D2 favorito · {n}{k}', f'memoria ≥{u}', [ap(x, fv(x) if m * s > 0 else 1 - fv(x), c(x)) for x, m in zip(F, me) if m is not None and abs(m) >= u])
E.cerrar()
