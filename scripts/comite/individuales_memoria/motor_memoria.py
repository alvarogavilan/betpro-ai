"""Motor y ciclismo (Kalshi 2025-26 + ESPN 2012-26). Uso: python3 -I motor_memoria.py <motor__kalshi.jsonl.gz> <motor__espn.jsonl.gz>"""
import sys, os, json, gzip, re, collections, unicodedata, bisect
from datetime import datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from base import *
ts = lambda s: datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp(); co = lambda p: p + .07 * p * (1 - p)
nm = lambda s: re.sub(r'\b(jr|sr|iii|ii)\b|[^a-z ]', '', unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower()).strip()
LG = {'f1': 'f1', 'nascar-premier': 'cup', 'nascar-secondary': 'oreilly', 'nascar-truck': 'truck'}; C = []
for l in gzip.open(sys.argv[2], 'rt'):
    e = json.loads(l)
    if e['lig'] not in LG or not e['c']: continue
    c = [x for x in e['c'] if x['tipo'] == 'Race' or e['lig'] != 'f1']
    if not c: continue
    c = c[-1]; n = re.search(r' at (?:the )?(.+)$', e['n']); cir = e['circ'] or (n[1] if n else 'Daytona' if 'Daytona 500' in e['n'] else None)
    C.append(dict(lg=LG[e['lig']], t=ts(c['f']), cir=nm(cir) if cir else None, res={nm(p[0]): p[1] for p in c['p'] if p[0] and p[1]}))
C.sort(key=lambda x: x['t']); U = collections.defaultdict(list); K_ = collections.defaultdict(list)
for x in C:
    x['m'] = {}
    for p, r in x['res'].items():
        u = U[(x['lg'], p)][-36:]; h = [v for t, v in K_[(x['lg'], x['cir'], p)] if t < x['t'] - 60 * 86400]
        if x['cir'] and len(h) >= 3: x['m'][p] = sum(h) / (len(h) + 4)
    for p, r in x['res'].items():
        u = U[(x['lg'], p)][-36:]
        if x['cir'] and len(u) >= 10: K_[(x['lg'], x['cir'], p)].append((x['t'], r - sum(u) / len(u)))
        U[(x['lg'], p)].append(r)
F = []; fa = collections.Counter(); TIPO = {'RACE': 'gana', 'TOP3': 'top 3', 'RACEPODIUM': 'top 3', 'TOP5': 'top 5', 'TOP10': 'top 10', 'TOP20': 'top 20'}
for l in gzip.open(sys.argv[1], 'rt'):
    m = json.loads(l); s = re.match(r'KX(NASCAR|F1|MOTOGP|INDYCAR|CYCLINGSTAGE)(.*)', m['serie']); dep = s and s[1]
    if not s or (dep != 'CYCLINGSTAGE' and s[2] not in TIPO) or m['result'] not in ('yes', 'no'): continue
    p = nm(m['yes_sub_title']); fin = ts(m['close_time']); x = None
    if dep in ('NASCAR', 'F1'):
        q = m['title'].lower(); lg = 'f1' if dep == 'F1' else 'cup' if 'cup' in q else 'truck' if 'truck' in q else 'oreilly'
        c = [x for x in C if x['lg'] == lg and x['t'] - 3600 < fin < x['t'] + 86400]; x = c[-1] if c else None
        if not x: fa[dep + ' sin carrera'] += 1; continue
        if p not in x['res']: fa[dep + ' sin piloto'] += 1
        t = x['t']
    else: t = ts(m['occurrence_datetime'] or m['close_time']); t = min(t, fin) - 6 * 3600   # sin hora de salida fiable: 6 h antes del cierre
    v = [c for c in m['v'] or [] if t - 43200 < c[0] <= t - 600]
    if not v or v[-1][1] is None or v[-1][2] is None or not 0 < v[-1][2] - v[-1][1] <= .10: fa[dep + ' sin foto'] += 1; continue
    b, a = v[-1][1:3]; F.append(dict(d=datetime.utcfromtimestamp(t).strftime('%Y-%m-%d') if False else datetime.fromtimestamp(t).strftime('%Y-%m-%d'), g=m['event_ticker'].split('-')[1], dep=dep, tipo=TIPO.get(s[2], 'etapa'), p=p, si=a if .05 <= a <= .95 else None, no=1 - b if .05 <= 1 - b <= .95 else None, y=float(m['result'] == 'yes'), pm=(a + b) / 2, mem=x['m'].get(p) if x else None, cir=x['cir'] if x else None))
F.sort(key=lambda x: (x['d'], x['g'], x['p'])); print('mercados con foto', collections.Counter((x['dep'], x['tipo']) for x in F).most_common(), dict(fa))
bet = lambda x, s: (x['d'], x['d'], (co(x['si']) if x['si'] else None) if s else (co(x['no']) if x['no'] else None), x['y'] if s else 1 - x['y'], x['p'])
for dep in ('NASCAR', 'F1', 'MOTOGP', 'INDYCAR', 'CYCLINGSTAGE'):
    L = [x for x in F if x['dep'] == dep]
    if len({x['d'] for x in L}) < 8: print(dep, 'sin datos'); continue
    E = Estudio(dep, cortes(sorted({x['d'] for x in L})))
    for a, z in ((.05, .2), (.2, .5), (.5, .95)):
        for s in (True, False): E.add('M4 tramo de precio', f'{a}-{z} → ' + ('Sí' if s else 'No'), [bet(x, s) for x in L if a <= x['pm'] < z])
    if dep in ('NASCAR', 'F1'):
        for u in (2, 4): E.add('M1 circuito', f'buena ≤−{u} → Sí', [bet(x, True) for x in L if x['mem'] is not None and x['mem'] <= -u]); E.add('M1 circuito', f'mala ≥+{u} → No', [bet(x, False) for x in L if x['mem'] is not None and x['mem'] >= u])
        me = memoria(L, lambda x: (x['p'], x['tipo']), lambda x: x['y'] - x['pm'], nmin=5)
        for u in (.03, .06):
            for s, n in ((1, ''), (-1, ' · CONTRA')): E.add('M3 piloto' + n, f'≥{u}', [bet(x, m * s > 0) for x, m in zip(L, me) if m is not None and abs(m) >= u])
    if dep == 'NASCAR':
        pel = lambda x: bool(re.search('daytona|talladega|atlanta', x['cir'] or '')) and x['tipo'] != 'gana'
        E.add('M2 pelotón', '≥0,40 → No', [bet(x, False) for x in L if pel(x) and x['pm'] >= .4]); E.add('M2 pelotón', '<0,40 → Sí', [bet(x, True) for x in L if pel(x) and x['pm'] < .4])
    E.cerrar()
