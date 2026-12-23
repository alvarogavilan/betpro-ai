"""Familia 8: derivados de una casa real (DraftKings, publicados por la API de ESPN) con apertura y última cuota previa. Dos entradas por mercado:
la 1.ª es Más/Sí y la 2.ª Menos/No (se verifica con el resultado). Uso: f8 <espn_dk.jsonl.gz> <dir>"""
import sys, os, gzip, json, collections, datetime as dt, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from base import medir, informe
pd.set_option('display.width', 210); pd.set_option('display.max_rows', 300)
ts = lambda s: dt.datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()
num = lambda v: float(v) if v not in (None, '', '-') else np.nan
PAR = {'Total Corners': 'corn', '1st Half Total': 'h1o', 'Both Teams To Score': 'btts', 'Team Total Goals': 'eqg', 'Team Total Corners': 'eqc', 'Corners - Handicap': 'corn_h', 'First Corner': 'corn_1', '1st Half Team Total Goals': 'h1eq',
       'Both Teams to Score - 1st Half': 'h1btts', 'Both Teams to Score - 2nd Half': 'h2btts', 'Total Goals - Odd/Even': 'impar', '1st Half Moneyline': 'h11x2', '2nd Half Moneyline': 'h21x2', 'First Goal (Team)': 'primero', 'Double Chance': 'doble', 'To Score 1st Half': 'marca1', 'To Score 2nd Half': 'marca2', 'Team Clean Sheet': 'cero'}
R = []; MM = []; J = []
for l in gzip.open(sys.argv[1], 'rt'):
    r = json.loads(l); ko = ts(r['f'])
    if len(r['res']) != 2 or r['st'] != 'STATUS_FULL_TIME': continue
    L, V = sorted(r['res'], key=lambda x: x['lado'] != 'home'); ls = [L['ls'], V['ls']]
    if min(map(len, ls)) < 2 or any(num(x) != num(x) for q in ls for x in q[:2]): continue
    h1, a1, h2, a2 = num(ls[0][0]), num(ls[1][0]), num(ls[0][1]), num(ls[1][1]); g, v = h1 + h2, a1 + a2
    if g != num(L['g']) or v != num(V['g']): continue
    st = r['stats']; hc, ac = [num((st.get(x['id']) or {}).get('wonCorners')) for x in (L, V)]
    if not (hc + ac > 0): hc = ac = np.nan
    pg = next(((q[3]) for q in r['ke'] if 'goal' in q[0]), None); own = any('own' in q[0] for q in r['ke'])
    dec = lambda o: (o or {}).get('decimal'); m = r['m']; c = m.get('close') or {}
    ml = [dec(((m.get(x) or {}).get('close') or {}).get('moneyLine')) if isinstance(((m.get(x) or {}).get('close') or {}).get('moneyLine'), dict) else None for x in ('homeTeamOdds', 'awayTeamOdds')]
    MM.append(dict(ev=r['ev'], lg=r['l'], ko=ko, n=r['n'], L=L['id'], V=V['id'], hc=hc, ac=ac, g=g, v=v, sp=num(m.get('spread')), ou=num(m.get('overUnder')), oO=dec(c.get('over')), oU=dec(c.get('under')), oX=dec(c.get('draw')), oH=ml[0], oA=ml[1], ref=(r['ref'] or [None])[0]))
    cnt = collections.Counter()
    carded = {a for q in r['ke'] if 'card' in q[0] for a in q[4][:1] if a}; gol = {q[4][0] for q in r['ke'] if ('goal' in q[0] or 'penalty---scored' in q[0]) and 'own' not in q[0] and q[4]}; jug = set(r['jug'])
    for p in r['ps']:
        k = p['k']; u = ts(p['u']) - 3 * 3600 if p.get('u') else ko
        if u > ko + 60: continue
        cu, op = p.get('current') or {}, p.get('open') or {}
        if k in ('Anytime Goalscorer', 'To Receive a Card'):
            if p.get('a') in jug and cu.get('over'): J.append((r['ev'], ko, r['l'], k, p['a'], num(cu['over']), num(op.get('over')), p['a'] in (gol if k[0] == 'A' else carded), len(carded)))
            continue
        kk = PAR.get(k)
        if not kk: continue
        t = p.get('t'); i = cnt[(kk, t)]; cnt[(kk, t)] += 1; loc = t == L['id']
        def gana(tg):
            if kk in ('corn',): d = hc + ac - tg; return d if i == 0 else -d
            if kk == 'eqc': d = (hc if loc else ac) - tg; return d if i == 0 else -d
            if kk == 'corn_h': return (hc - ac if loc else ac - hc) + tg
            if kk == 'h1o': d = h1 + a1 - tg; return d if i == 0 else -d
            if kk == 'eqg': d = (g if loc else v) - tg; return d if i == 0 else -d
            if kk == 'h1eq': d = (h1 if loc else a1) - tg; return d if i == 0 else -d
            b = {'btts': g > 0 and v > 0, 'h1btts': h1 > 0 and a1 > 0, 'h2btts': h2 > 0 and a2 > 0, 'impar': (g + v) % 2 == 1}
            if kk in b: return (1 if b[kk] else -1) * (1 if i == 0 else -1)
            if kk in ('marca1', 'marca2'): x = (h1 if loc else a1) if kk[-1] == '1' else (h2 if loc else a2); return (1 if x > 0 else -1) * (1 if i == 0 else -1)
            if kk == 'cero': return (1 if (v if loc else g) == 0 else -1) * (1 if i == 0 else -1)
            s = lambda a, b: (1 if (a > b if loc else b > a) else -1) if t else (1 if a == b else -1)
            if kk == 'h11x2': return s(h1, a1)
            if kk == 'h21x2': return s(h2, a2)
            if kk == 'primero': return None if own else ((1 if g + v == 0 else -1) if not t else (1 if pg == t else -1)) if (pg or g + v == 0) else None
            return None
        for w, o in (('cierre', cu), ('apert', op)):
            if o.get('over') is None: continue
            y = gana(num(o.get('target')) if 'target' in o else 0)
            if y is None or y != y: continue
            R.append((r['ev'], kk, w, ('L' if loc else 'V') if t else 'X' if kk in ('h11x2', 'h21x2', 'primero') else '-', i, num(o.get('target')) if 'target' in o else 0., num(o['over']), y, u - ko))
d = pd.DataFrame(R, columns='ev k w eq i tg o y du'.split()); m = pd.DataFrame(MM).drop_duplicates('ev'); j = pd.DataFrame(J, columns='ev ko lg k a o op gana ntar'.split())
d['pl'] = np.where(d.y > 0, d.o - 1, np.where(d.y == 0, 0., -1.)); d['gana'] = np.where(d.y == 0, np.nan, d.y > 0).astype(float); d['p'] = 1 / d.o
q = m.ko.quantile([.5, .75]).values; print('partidos', len(m), 'cortes', pd.to_datetime(q, unit='s'), 'con córners', m.hc.notna().sum())
for x in (m, j): x['f'] = np.where(x.ko < q[0], 'E', np.where(x.ko < q[1], 'L', 'C'))
d = d.merge(m, on='ev'); d['par'] = d.ev; j['par'] = j.ev; j['p'] = 1 / j.o; j['pl'] = np.where(j.gana, j.o - 1, -1.); d.to_pickle(sys.argv[2] + '/dk.pkl'); m.to_pickle(sys.argv[2] + '/dkm.pkl'); j.to_pickle(sys.argv[2] + '/dkj.pkl')
print(d[(d.f != 'C') & (d.w == 'cierre')].groupby(['k', 'i']).agg(n=('o', 'size'), p=('p', 'mean'), real=('gana', 'mean'), roi=('pl', 'mean')).round(3).to_string())
print(j[j.f != 'C'].groupby('k').agg(n=('o', 'size'), p=('p', 'mean'), real=('gana', 'mean'), roi=('pl', 'mean')).round(3))
