"""Tabla única de combates de la UFC: ficha + cierre de casas (nlbair/ufc-data, CC BY 4.0; cuotas de origen BestFightOdds), total de asaltos con
precio (API pública de ESPN), recinto / sustituto / peso fallado (Wikipedia, volcado oficial) y nacionalidad (ESPN). Todo lo «previo» sale solo de
combates anteriores. Uso: python3 -I tabla_ufc.py <ufc_all_fights_wide.csv> <dir individuales-datos> <salida.pkl>"""
import csv, json, gzip, re, sys, html, unicodedata, collections, pickle
from datetime import date, datetime, timedelta
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tabla_norm import norm
CSVF, D, OUT = sys.argv[1:4]
def dec(a):
    try: a = float(a)
    except Exception: return None
    return None if a == 0 else 1 + (a / 100 if a > 0 else 100 / -a)
def num(x):
    try: v = float(x); return v if v == v else None
    except Exception: return None
F = []
for r in csv.DictReader(open(CSVF)):
    x = dict(id=r['fight_id'], f=date.fromisoformat(r['event_date'][:10]), ev=r['event_name'], ciudad=r['event_city'], pais=r['event_country'], div=r['bout_division'], rds=int(r['scheduled_rounds'] or 3), fin=r['finish_type'], ronda=num(r['end_round']),
             dur=num(r['fight_duration_sec']), res=r['result_f1'], titulo=r['is_title_bout'] == 'True', n=[r['f1_name'], r['f2_name']], fid=[r['f1_id'], r['f2_id']], edad=[num(r['f1_age']), num(r['f2_age'])], alt=[num(r['f1_height_cm']), num(r['f2_height_cm'])],
             env=[num(r['f1_reach_cm']), num(r['f2_reach_cm'])], guardia=[r['f1_stance'], r['f2_stance']], ab=[dec(r['f1_open']), dec(r['f2_open'])],
             ci=[[dec(r[f'f{k}_close_low']), dec(r[f'f{k}_close_high'])] for k in '12'], td=[num(r['f1_tot_td_att']), num(r['f2_tot_td_att'])], sig=[num(r['f1_tot_sig_str_landed']), num(r['f2_tot_sig_str_landed'])])
    x['ci'] = [None if None in c else (min(c), sum(c) / 2) for c in x['ci']]; F.append(x)
F.sort(key=lambda x: (x['f'], x['id']))
# --- historia previa
H = collections.defaultdict(list)
for x in F:
    x['prev'] = [list(H[i]) for i in x['fid']]
    for k in (0, 1):
        g = x['res'] == ('W' if k == 0 else 'L')
        H[x['fid'][k]].append(dict(f=x['f'], g=g, fin=x['fin'], dur=x['dur'] or 0, td=x['td'][k] or 0, sig=x['sig'][k] or 0, rec=x['sig'][1 - k] or 0, pais=x['pais']))
# --- ESPN
At = json.load(gzip.open(f'{D}/espn_atletas.json.gz', 'rt')); IDX = collections.defaultdict(list)
for l in gzip.open(f'{D}/espn_mma.jsonl.gz', 'rt'):
    e = json.loads(l)
    if e['lig'] != 'ufc': continue
    for c in e['c']:
        ns = [norm((At.get(p['id']) or {}).get('fullName')) for p in c['p']]
        if len(ns) == 2: IDX[frozenset(ns)].append((date.fromisoformat((c['f'] or e['f'])[:10]), c, dict(zip(ns, [At.get(p['id']) or {} for p in c['p']]))))
porap = collections.defaultdict(list)
for k, v in IDX.items(): porap[frozenset(n.split()[-1] for n in k if n)] += v
MES = {m: i + 1 for i, m in enumerate('January February March April May June July August September October November December'.split())}
def fecha(s):
    m = re.search(r'(\d{4})-(\d\d)-(\d\d)', s) 
    try:
        if m: return date(*map(int, m.groups()))
        m = re.search(r'(' + '|'.join(MES) + r')\.? (\d{1,2}),? (\d{4})', s)
        if m: return date(int(m.group(3)), MES[m.group(1)], int(m.group(2)))
        m = re.search(r'(\d{1,2}) (' + '|'.join(MES) + r') (\d{4})', s)
        if m: return date(int(m.group(3)), MES[m.group(2)], int(m.group(1)))
    except Exception: pass
# --- combates de ESPN posteriores al último de la tabla (sin cierre de casas; sirven para totales, duración y método)
ult = max(x['f'] for x in F); prox = sorted((v[0][0], k, v[0]) for k, v in ((k, [z for z in v if z[0] > ult + timedelta(days=1)]) for k, v in IDX.items()) if v)
IDN = {}
for x in F:
    for k in (0, 1): IDN[norm(x['n'][k])] = x['fid'][k]
for f, k, (_, c, at) in prox:
    r = (c['st'].get('result') or {}); m = str(r.get('name') or r.get('displayName') or '').lower(); ns = [norm((At.get(p['id']) or {}).get('fullName')) for p in c['p']]; q = [At[p['id']] for p in c['p']]
    if not any(p['w'] for p in c['p']) or not c['st'].get('period'): continue
    mm, ss = (str(c['st'].get('displayClock') or '5:00').split(':') + ['0'])[:2]; rds = c['rds'] or 3; fin = 'decision' if 'decision' in m else 'submission' if 'submission' in m else 'ko_tko' if 'ko' in m else 'dq'
    t = (c['tipo'] or '').lower(); dv = next((z for z in ('strawweight', 'flyweight', 'bantamweight', 'featherweight', 'lightweight', 'welterweight', 'middleweight', 'light heavyweight', 'heavyweight') if z in t), '')
    dv = 'lightheavyweight' if 'light heavy' in t else dv; dv = 'womens' + dv if 'women' in t else dv
    ed = [((f - fecha(a['dateOfBirth'])).days / 365.25) if a.get('dateOfBirth') else None for a in q]; ids = [IDN.get(n, 'e:' + n) for n in ns]
    x = dict(id='e' + str(c['id']), f=f, ev='', ciudad='', pais='', div=dv, rds=rds, fin=fin, ronda=c['st']['period'], dur=900 if fin == 'decision' and rds == 3 else rds * 300 if fin == 'decision' else (c['st']['period'] - 1) * 300 + int(mm) * 60 + int(float(ss)), res='W' if c['p'][0]['w'] else 'L', titulo=False,
             n=[a['fullName'] for a in q], fid=ids, edad=ed, alt=[(a.get('height') or 0) * 2.54 or None for a in q], env=[(a.get('reach') or 0) * 2.54 or None for a in q], guardia=[a.get('st') for a in q], ab=[None] * 2, ci=[None] * 2, td=[0, 0], sig=[0, 0], esp=True)
    x['prev'] = [list(H[i]) for i in ids]; F.append(x)
    for j in (0, 1): H[ids[j]].append(dict(f=f, g=x['res'] == 'WL'[j], fin=fin, dur=x['dur'], td=0, sig=0, rec=0, pais=''))
PRI = ['Consensus', 'Bet365', 'PointsBet', 'ESPN BET', 'DraftKings', 'DraftKings (old)', 'Sugarhouse (New Jersey)', 'Westgate', 'Betradar', 'Wynn', 'Caesars Sportsbook', "Caesar's"]
for x in F:
    ns = [norm(n) for n in x['n']]; c = [y for y in IDX.get(frozenset(ns), []) if abs((y[0] - x['f']).days) <= 2] or [y for y in porap.get(frozenset(n.split()[-1] for n in ns if n), []) if abs((y[0] - x['f']).days) <= 2]
    x['nac'] = [None, None]; x['ou'] = {}
    if not c: continue
    at = c[0][2]
    for k in (0, 1):
        a = at.get(ns[k]) or next((v for n, v in at.items() if n and n.split()[-1] == ns[k].split()[-1]), {}); x['nac'][k] = a.get('citizenship')
    for o in c[0][1]['odds']:
        p = (o.get('provider') or {}).get('name'); 
        if o.get('overUnder') and dec(o.get('overOdds')) and dec(o.get('underOdds')): x['ou'][p] = (o['overUnder'], dec(o['overOdds']), dec(o['underOdds']))
    x['tot'] = next((x['ou'][p] for p in PRI if p in x['ou']), None)
# --- Wikipedia: recinto, sustituto, peso
W = json.load(gzip.open(f'{D}/wiki_ufc.json.gz', 'rt')); PAG = []
for t, x in W.items():
    if re.match(r'\d{4} in UFC', t): continue
    x = html.unescape(x); d = None
    for m in re.finditer(r'\|\s*date\s*=\s*(.+)', x[:6000]):
        if d: break
        g = re.search(r'\|(\d{4})\|(\d{1,2})\|(\d{1,2})', m.group(1)); d = date(*map(int, g.groups())) if g else fecha(m.group(1))
    v = re.search(r'\|\s*venue\s*=\s*(.+)', x); v = re.sub(r'<.*?>|[\[\]]', '', v.group(1)) if v else ''
    if not d: continue
    x = re.sub(r'<ref[^>/]*/>', '', x); x = re.sub(r'<ref.*?</ref>', lambda m: (lambda y: f' {{R{y}}} ' if y else ' ')(fecha(re.search(r'\|\s*date\s*=\s*([^|}]+)', m.group(0)).group(1)) if re.search(r'\|\s*date\s*=\s*([^|}]+)', m.group(0)) else None), x, flags=re.S)
    x = re.sub(r'\[\[(?:[^|\]]*\|)?([^\]]*)\]\]', r'\1', x); PAG.append((d, t, v, x))
def nombres(s, ns):
    s = ' ' + norm(s) + ' '; return [i for i, n in enumerate(ns) if n and (f' {n} ' in s)], [i for i, n in enumerate(ns) if n and (f' {n.split()[-1]} ' in s)]
porf = collections.defaultdict(list)
for x in F: porf[x['f']].append(x)
nw = 0
for f, L in porf.items():
    for x in L: x['apex'] = x['wiki'] = None; x['sus'] = [None, None]; x['peso'] = [False, False]
    c = [p for p in PAG if abs((p[0] - f).days) <= 1]
    if not c: continue
    nw += len(L); d, t, v, tx = c[0]
    if len(c) > 1: d, t, v, tx = max(c, key=lambda p: sum(norm(L[i]['n'][0]) in norm(p[3]) for i in range(len(L))))
    for x in L: x['wiki'] = t; x['apex'] = 'Apex' in v or 'APEX' in v
    prosa = tx.split('==Results')[0].split('== Results')[0]; todos = [(x, k, norm(x['n'][k])) for x in L for k in (0, 1)]; ns = [a[2] for a in todos]
    fr = re.split(r'(?<=[.\n])\s+(?=[A-Z{*\'])', prosa)
    for i, s in enumerate(fr):
        for m in re.finditer(r'replaced by ', s):
            c_ = nombres(re.split(r'[;,]| and | who | in | for ', s[m.end():m.end() + 110])[0], ns); q = c_[0] or c_[1]
            r = re.findall(r'\{R(\d{4}-\d\d-\d\d)\}', ' '.join(fr[i:i + 3])); av = (f - date.fromisoformat(r[0])).days if r else None
            if len(q) >= 1: x, k, _ = todos[q[0]]; x['sus'][k] = av if av is not None and 0 <= av < 400 else 999
        for m in re.finditer(r'(stepped in|as (?:a |the |short[- ]notice )*replacement|serv\w+ as)', s):
            if 'replacement' not in s and 'stepped in' not in s: continue
            q = nombres(s[:m.start()][-90:], ns)[0]; r = re.findall(r'\{R(\d{4}-\d\d-\d\d)\}', ' '.join(fr[i:i + 3])); av = (f - date.fromisoformat(r[0])).days if r else None
            if q: x, k, _ = todos[q[-1]]; x['sus'][k] = x['sus'][k] or (av if av is not None and 0 <= av < 400 else 999)
        if re.search(r'(weighed in (?:at|over)|missed weight|over (?:the|his|her) .{0,40}limit)', s) and re.search(r'over|above|missed|heavy', s):
            m = re.search(r'weighed in|missed weight|came in', s)
            if m:
                q = nombres(s[max(0, m.start() - 70):m.start()], ns); q = q[0] or q[1]
                if q and not re.search(r'did not miss|successfully', s): x, k, _ = todos[q[-1]]; x['peso'][k] = True
pickle.dump(F, open(OUT, 'wb'))
con = lambda f: sum(bool(f(x)) for x in F)
print('combates', len(F), '· con página', nw, '· Apex', con(lambda x: x['apex']), '· total con precio', con(lambda x: x.get('tot')), '· nacionalidad de los dos', con(lambda x: all(x['nac'])))
print('sustitutos', con(lambda x: any(x['sus'])), '· con aviso ≤14 d', con(lambda x: any(s and s <= 14 for s in x['sus'])), '≤30', con(lambda x: any(s and s <= 30 for s in x['sus'])), '· peso fallado', con(lambda x: any(x['peso'])), '· los dos', con(lambda x: all(x['peso'])))
import random; random.seed(1)
print([(str(x['f']), x['n'], x['sus']) for x in random.sample([x for x in F if any(x['sus'])], 5)]); print([(str(x['f']), x['n'], x['peso']) for x in random.sample([x for x in F if any(x['peso'])], 5)])
