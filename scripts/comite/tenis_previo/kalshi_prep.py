"""Kalshi → apuestas ejecutables antes del partido: último libro ≥ 25 min antes del inicio con horquilla ≤ 0,06. Coste = venta + 0,07·p(1−p).
Uso: python3 -W ignore kalshi_prep.py <kalshi_mercados.jsonl.gz> <salida.pkl> <libros.jsonl.gz>..."""
import sys, os, re, json, gzip, pickle
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from collections import Counter, defaultdict
from sitios import nn
def lee(f):
    try:
        for l in gzip.open(f, 'rt'): yield json.loads(l)
    except EOFError: pass
Q = {}
for f in sys.argv[3:]:
    for d in lee(f):
        if d['h']: Q[d['t']] = (d['i'], d['h'])
M = {}; LAD = defaultdict(dict)
for d in lee(sys.argv[1]):
    s = d['serie']; x = d['ticker'].split('-')
    if re.search(r'(MATCH|DOUBLES)$', s) and 'EXACT' not in s and len(x) == 3: LAD[(s, x[1])][x[2]] = nn(d.get('yes_sub_title') or '')
    if d['ticker'] in Q: M[d['ticker']] = d
EV = {}; ch = Counter()
def libro(h):
    z = [x for x in h if x[0] <= -.4 and x[1] is not None and x[2] is not None]
    if not z: return None
    _, b, a = z[-1][:3]; return (b, a) if 0 < b < a < 1 and a - b <= .0601 else None
c = lambda p: p + .07 * p * (1 - p)
COD = defaultdict(dict)
for (s, k), v in LAD.items():
    if len(v) == 2: COD[k].setdefault(s, v)
for t, m in M.items():
    s = m['serie']; x = t.split('-'); i, h = Q[t]; b = libro(h); ch[(s, 'libro' if b else 'no')] += 1
    if not b or m['result'] not in ('yes', 'no'): continue
    dob = 'DOUBLES' in s; cand = [v for q, v in COD.get(x[1], {}).items() if ('DOUBLES' in q) == dob and (('WTA' in q or 'ITFW' in q) == ('WTA' in s or 'ITFW' in s) or 'CUP' in q)]
    if not cand: ch['sin cruce'] += 1; continue
    lad = cand[0]; cs = sorted(lad); J = [lad[k] for k in cs]; sx = 'F' if 'WTA' in s or 'ITFW' in s else 'M'
    e = EV.setdefault((x[1], sx, dob), dict(k=x[1], sx=sx, dob=dob, J=J, ini=i, serie=s, bets=[], q=None))
    y = float(m['result'] == 'yes'); (bi, ak), ano = b, 1 - b[0]; li = m.get('floor_strike'); su = nn(m.get('yes_sub_title') or '')
    j = next((n for n in (0, 1) if su.startswith(J[n]) and J[n]), None); A = lambda tp, w, l, p, yy: e['bets'].append((tp, w, l, p, c(p), yy))
    if re.search(r'(MATCH|DOUBLES)$', s) and 'EXACT' not in s:
        j = cs.index(x[2]) if x[2] in cs else None
        if j is None: continue
        A('moneyline', j, None, ak, y); A('moneyline', 1 - j, None, ano, 1 - y); m0 = (bi + ak) / 2; e['q'] = m0 if j == 0 else 1 - m0; e['serie'] = s; e['gana'] = j if y else 1 - j
    elif 'TOTAL' in s: tp = 'set_totals' if 'SETS' in s else 'match_totals'; A(tp, 'M', li, ak, y); A(tp, 'm', li, ano, 1 - y)
    elif 'SPREAD' in s and j is not None and li is not None: tp = 'set_handicap' if 'SSPREAD' in s else 'game_handicap'; A(tp, j, -li, ak, y); A(tp, 1 - j, li, ano, 1 - y)
    elif 'EXACT' in s and j is not None:
        n = re.search(r'(\d) (\d)|(\d)-(\d)', m['yes_sub_title']); r = re.findall(r'\d', m['yes_sub_title'])[-2:]
        if r == ['2', '0']: A('set_handicap', j, -1.5, ak, y); A('set_handicap', 1 - j, 1.5, ano, 1 - y)
        A('exacto_' + ''.join(r), j, None, ak, y); A('exacto_no_' + ''.join(r), j, None, ano, 1 - y)
    elif 'SETWINNER' in s:
        j = cs.index(x[3]) if len(x) > 3 and x[3] in cs else j
        if j is not None: A('first_set_winner', j, None, ak, y); A('first_set_winner', 1 - j, None, ano, 1 - y)
    elif 'ACES' in s: A('aces', 'M', li, ak, y); A('aces', 'm', li, ano, 1 - y)
pickle.dump(EV, open(sys.argv[2], 'wb'), protocol=4); print(len(EV), sorted(ch.items(), key=str)); print(Counter(b[0] for e in EV.values() for b in e['bets']))
