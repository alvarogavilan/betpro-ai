"""D. MLB: golpeados, represalias y expulsiones en el partido anterior entre los mismos. Uso: python3 d_mlb.py"""
import sys, os, glob, re; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ev import *
from collections import Counter, defaultdict
D0 = '/home/user/ag_datos/ola2_disciplina_otros/'; f = D0 + 'mlb.pkl'
if not os.path.exists(f):
    G = []
    for fi in sorted(glob.glob(D0 + 'retro/20*.E??')):
        if not 2017 <= int(os.path.basename(fi)[:4]) <= 2025: continue
        g = None
        for l in open(fi, encoding='latin-1'):
            l = l.rstrip('\r\n')
            if l.startswith('id,'): g = dict(id=l[3:], hp=[0, 0], bb=[0, 0], ej=[], ros={}); G.append(g)
            elif l.startswith('info,'):
                k = l.split(',')
                if k[1] in ('visteam', 'hometeam', 'date', 'number', 'umphome', 'gametype'): g[k[1]] = k[2]
            elif l.startswith(('start,', 'sub,')): k = l.split(','); g['ros'][k[1]] = int(k[-3])
            elif l.startswith('stat,bline,'): k = l.split(','); g['hp'][int(k[3])] += max(0, int(k[15] or 0)); g['bb'][int(k[3])] += max(0, int(k[16] or 0)); g['ros'].setdefault(k[2], int(k[3]))
            elif l.startswith('com,') and re.match(r'com,"+ej,', l): k = l.replace('"', '').split(','); g['ej'].append((k[2], k[3], k[4], ','.join(k[5:])))
    pd.DataFrame(G).to_pickle(f)
G = pd.read_pickle(f); G = G[G.gametype.fillna('regular').isin(['regular'])].copy(); G['d'] = pd.to_datetime(G.date); G['y'] = G.d.dt.year; G = G.sort_values(['d', 'number']).reset_index(drop=True)
Cn = defaultdict(Counter)
for r in G.itertuples():
    for p, rol, u, m in r.ej:
        if p not in r.ros: Cn[(p, r.y)].update([r.visteam, r.hometeam])
def eq(r, p): return (r.visteam, r.hometeam)[r.ros[p]] if p in r.ros else max((r.visteam, r.hometeam), key=lambda t: Cn[(p, r.y)][t])
VEN = re.compile(r'hbp|hit by pitch|hitting|throwing|fight|brawl|bench clear|retaliat|warning|charging', re.I)
G['ejt'] = [[(eq(r, p), u, bool(VEN.search(m)), rol) for p, rol, u, m in r.ej] for r in G.itertuples()]
G['hpt'] = [a[0] + a[1] for a in G.hp]; G['bbt'] = [a[0] + a[1] for a in G.bb]; G['par'] = [tuple(sorted(x)) for x in zip(G.hometeam, G.visteam)]
g = G.groupby(['y', 'par']); G['ud'] = (G.d - g.d.shift(1)).dt.days; G['uh'] = g.hpt.shift(1); G['ue'] = g.ejt.shift(1)
ok = G.ud <= 3; G['cont'] = ok
G['D1'] = ok & (G.uh >= 3); G['D2'] = [bool(o) and any(e[2] for e in x) for o, x in zip(ok, G.ue)]
G['e_h'] = [bool(o) and any(e[0] == h for e in x) for o, x, h in zip(ok, G.ue, G.hometeam)]; G['e_a'] = [bool(o) and any(e[0] == h for e in x) for o, x, h in zip(ok, G.ue, G.visteam)]
# D4: arbitro de home que expulso a alguien del equipo en los 3 dias previos
hist = defaultdict(list); q4 = []
for r in G.itertuples():
    q4.append([any((r.d - d).days <= 3 and (r.d - d).days >= 0 for d in hist[(t, r.umphome)]) for t in (r.hometeam, r.visteam)])
    for t, u, v, rol in r.ejt: hist[(t, u)].append(r.d)
G['q_h'] = [x[0] for x in q4]; G['q_a'] = [x[1] for x in q4]
print('partidos', len(G), 'expulsiones', sum(map(len, G.ejt)), {s: int(G[s].sum()) for s in ('D1', 'D2', 'e_h', 'e_a', 'q_h', 'q_a')})
b = pd.read_pickle('/home/user/ag_datos/mapa/base.pkl'); b = b[b.liga == 'mlb']
R = {'Angels': 'ANA', 'Diamondbacks': 'ARI', 'Braves': 'ATL', 'Orioles': 'BAL', 'Red Sox': 'BOS', 'White Sox': 'CHA', 'Cubs': 'CHN', 'Reds': 'CIN', 'Indians': 'CLE', 'Guardians': 'CLE', 'Rockies': 'COL', 'Tigers': 'DET', 'Astros': 'HOU', 'Royals': 'KCA', 'Dodgers': 'LAN', 'Marlins': 'MIA', 'Brewers': 'MIL', 'Twins': 'MIN', 'Yankees': 'NYA', 'Mets': 'NYN', 'Phillies': 'PHI', 'Pirates': 'PIT', 'Padres': 'SDN', 'Mariners': 'SEA', 'Giants': 'SFN', 'Cardinals': 'SLN', 'Rays': 'TBA', 'Rangers': 'TEX', 'Blue Jays': 'TOR', 'Nationals': 'WAS'}
def cod(n):
    for k, v in R.items():
        if str(n).endswith(k): return v
    return 'ATH' if 'Athletics' in str(n) else None
b['hc'] = b.hn.map(cod); b['ac'] = b.an.map(cod); G['h_'] = G.hometeam.replace('OAK', 'ATH'); G['a_'] = G.visteam.replace('OAK', 'ATH')
b['dia'] = b.t.dt.tz_convert('America/New_York').dt.strftime('%Y-%m-%d'); G['dia'] = G.d.dt.strftime('%Y-%m-%d')
b = b.sort_values('t'); b['nn'] = b.groupby(['dia', 'hc']).cumcount(); G['nn'] = G.groupby(['dia', 'h_']).cumcount()
X = G.merge(b[['dia', 'hc', 'ac', 'nn', 'to', 'qo', 'qu', 'mh', 'ma', 'ph', 'pa']], left_on=['dia', 'h_', 'a_', 'nn'], right_on=['dia', 'hc', 'ac', 'nn'], how='left')
X['dc'] = X.ph + X.pa - X.to; print('con cuota', X.to.notna().sum(), 'de', len(X)); X['mg'] = 1 / X.mh + 1 / X.ma; print('margen ganador por año', X.groupby('y').mg.median().round(3).to_dict(), 'total', (1 / X.qo + 1 / X.qu).groupby(X.y).median().round(3).to_dict())
base = X[X.cont].groupby('y')[['hpt', 'bbt', 'dc']].mean()
print('\nEFECTO frente al resto de partidos de la misma serie (media del año)')
for s, m in (('D1 ≥3 golpeados ayer', X.D1), ('D2 represalia/tangana ayer', X.D2), ('expulsado ayer (cualquiera)', X.e_h | X.e_a), ('D4 árbitro que expulsó', X.q_h | X.q_a)):
    print(f'{s:30s}', '  '.join(f'{c} n{z((X[c]-X.y.map(base[c]))[m])[0]} {z((X[c]-X.y.map(base[c]))[m])[1]:+.2f} (z{z((X[c]-X.y.map(base[c]))[m])[2]:+.1f})' for c in ('hpt', 'bbt', 'dc')))
C = [('2017-01-01', '2020-01-01'), ('2020-01-01', '2023-01-01'), ('2023-01-01', '2026-01-01')]; X['tot'] = X.ph + X.pa; print()
for s in ('D1', 'D2'):
    for mas in (True, False): x = X[X[s] & X.to.notna()]; fase(f'{s} {"Más" if mas else "Menos"}', gan(ou(x.tot, x.to, mas), x.qo if mas else x.qu), x.d, C)
def ml(nom, mh, ma, contra):
    a = X[mh & ~ma & X.mh.notna()]; c = X[ma & ~mh & X.mh.notna()]; v = lambda x, loc: gan((x.ph > x.pa) == loc, np.where(loc, x.mh, x.ma))
    fase(nom, np.r_[v(a, not contra), v(c, contra)], np.r_[a.d, c.d], C)
ml('D3 a favor del equipo con expulsado ayer', X.e_h, X.e_a, False); ml('D3 en contra', X.e_h, X.e_a, True); ml('D4 contra el equipo al que expulsó', X.q_h, X.q_a, True)
