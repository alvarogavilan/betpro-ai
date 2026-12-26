"""Anexo 1: Corea y Japón, total de carreras en Kalshi, con las reglas fijadas el 18/12 en mercados_nicho (calor, viento, frío). Compra al ask con comisión.
Línea principal = la más cercana al 50 % en la última vela que acaba antes del inicio (hora oficial). Uso: python3 asia.py <dir datos asia> <kalshi KBO> <kalshi NPB>"""
import sys, os, json, gzip, math, re, collections; import numpy as np; from datetime import timedelta, timezone, datetime; from zoneinfo import ZoneInfo
A = os.path.dirname(os.path.abspath(__file__)); [sys.path.insert(0, x) for x in (os.path.join(A, '..', 'mercados_nicho'), A)]
from calendario_asia import EST, kbo_partidos, npb_partidos; from motor import inf, tx
CO = {'npb': dict(YOK='DeNA', HAN='阪神', YOM='巨人', HIR='広島', HOK='日本ハム', FUK='ソフトバンク', SAI='西武', TOH='楽天', CHI='ロッテ', YAK='ヤクルト', CHU='中日', ORI='オリックス'),
      'kbo': dict(LG='LG', KT='KT', SSG='SSG', NC='NC', DOO='두산', KIA='KIA', LOT='롯데', SAM='삼성', HAN='한화', KIW='키움', DOB='두산', LOG='롯데', SAL='삼성', HAE='한화', KTW='KT', NCD='NC', LGT='LG')}
U = []
for lg, f in (('kbo', sys.argv[2]), ('npb', sys.argv[3])):
    if not os.path.exists(f): continue
    P = {}
    for l in gzip.open(f'{sys.argv[1]}/{lg}_crudo.jsonl.gz', 'rt'):
        d = json.loads(l)
        if d['y'] == 2026:
            for p in kbo_partidos(2026, d['js']) if lg == 'kbo' else npb_partidos(2026, d['html']): P.setdefault((p['t'].date(), frozenset((p['loc'], p['vis']))), []).append(p)
    E = collections.defaultdict(list); mal = collections.Counter()
    for l in gzip.open(f, 'rt'): r = json.loads(l); E[r['event_ticker']].append(r)
    for ev, R in E.items():
        m = re.search(r'-(\d{2}[A-Z]{3}\d{2})(\d{4})?([A-Z]+?)(G?\d)?$', ev); eq = m[3]; c = CO[lg]; par = [(eq[:i], eq[i:]) for i in range(2, len(eq) - 1) if eq[:i] in c and eq[i:] in c]
        if not par or not m[2]: mal['código ' + eq] += 1; continue
        t = datetime.strptime(m[1].title() + m[2], '%y%b%d%H%M').replace(tzinfo=ZoneInfo('America/New_York')); g = P.get((t.astimezone(timezone(timedelta(hours=9))).date(), frozenset(c[x] for x in par[0])), [])
        g = [p for p in g if p['cl'] is not None and abs((p['t'] - t).total_seconds()) < 5400]
        if len(g) != 1: mal['sin partido único'] += 1; continue
        p = g[0]; tot = p['cl'] + p['cv']; bien = [(tot > r['floor_strike']) == (r['result'] == 'yes') for r in R]
        if not all(bien): mal['resultado distinto'] += 1; continue
        t0 = min(p['t'], t).timestamp(); o = []
        for r in R:
            v = [x for x in r['velas'] or [] if x[0] <= t0 and x[1] and x[2] and x[2] < 1]
            if v: o.append((abs((v[-1][1] + v[-1][2]) / 2 - .5), r['floor_strike'], v[-1][1], v[-1][2]))
        if not o: mal['sin precio previo'] += 1; continue
        _, k, bid, ask = min(o); co = lambda q: q + .07 * q * (1 - q); w = None; y = os.path.join(sys.argv[1], f'meteo_{p["est"]}.json.gz')
        U.append(dict(lg=lg, p=p, k=k, sp=ask - bid, mas=(tot > k) / co(ask) - 1, menos=(tot < k) / co(1 - bid) - 1, d=tot - k))
    print(lg, 'eventos', len(E), 'descartes', dict(mal.most_common(8)))
M = {}
for u in U:
    e = u['p']['est']; u['T'] = u['v'] = np.nan; f = f'{sys.argv[1]}/meteo_{e}.json.gz'
    if e and e not in M and os.path.exists(f): m = json.load(gzip.open(f, 'rt')); M[e] = ({t: i for i, t in enumerate(m['time'])}, m)
    if e in M:
        ii = [M[e][0].get((u['p']['t'].astimezone(timezone.utc).replace(minute=0) + timedelta(hours=h)).strftime('%Y-%m-%dT%H:%M')) for h in range(3)]
        if None not in ii: u['T'], u['v'] = (float(np.mean([M[e][1][c][i] for i in ii])) for c in ('temperature_2m', 'wind_speed_10m'))
    u['ab'] = bool(e) and EST[e]['techo'] == 'abierto'
print('partidos con precio', len(U), 'margen medio entre compra y venta', round(np.mean([u['sp'] for u in U]), 3), 'sin tiempo', sum(np.isnan(u['T']) for u in U))
V = lambda u: u['p']['est'] and any(x in u['p']['est'] for x in ('koshien', 'jingu', 'sajik', 'chiba')) and u['v'] >= 6
def R(n, c, l): x = [u[l] for u in U if c(u)]; print(f'{n:46s}', tx(inf(x)), '· carreras − línea', round(float(np.mean([u['d'] for u in U if c(u)])), 2) if x else '')
R('REGLA Más: ≥30 °C abierto o viento ≥6 en los 4', lambda u: (u['ab'] and u['T'] >= 30) or V(u), 'mas'); R('REGLA Menos: <12 °C', lambda u: u['ab'] and u['T'] < 12, 'menos')
R('  solo calor', lambda u: u['ab'] and u['T'] >= 30, 'mas'); R('  solo viento', V, 'mas'); R('control: todo Más', lambda u: True, 'mas'); R('control: todo Menos', lambda u: True, 'menos')
