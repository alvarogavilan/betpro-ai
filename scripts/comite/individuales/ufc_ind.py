"""UFC: (1) ganador al cierre de casas 2013-26 con factores nuevos (sustituto, peso fallado, altitud, huso, público local, jaula pequeña del Apex) y
(2) total de asaltos 2019-26 con el precio de ESPN (Consensus, Bet365, PointsBet, ESPN BET, DraftKings).
Uso: python3 -I ufc_ind.py <ufc.pkl> <salida (prefijo json)>"""
import sys, os, pickle, math, collections, warnings
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import Estudio, cortes
F = pickle.load(open(sys.argv[1], 'rb'))
ALT = {'Mexico City': 2240, 'Salt Lake City': 1288, 'Denver': 1609, 'Broomfield': 1640, 'Albuquerque': 1619, 'Bogota': 2640, 'Monterrey': 540}
HP = dict(USA=-6, Canada=-6, Mexico=-6, Brazil=-3, Argentina=-3, Chile=-4, Peru=-5, Ecuador=-5, Colombia=-5, Venezuela=-4, Cuba=-5, England=0, Scotland=0, Wales=0, Ireland=0, Portugal=0, Iceland=0, France=1, Germany=1, Spain=1, Italy=1, Poland=1, Netherlands=1, Belgium=1, Switzerland=1,
          Austria=1, Sweden=1, Norway=1, Denmark=1, Croatia=1, Serbia=1, Finland=2, Romania=2, Bulgaria=2, Ukraine=2, Lithuania=2, Moldova=2, Israel=2, Turkey=3, Russia=3, Georgia=4, Armenia=4, Azerbaijan=4, Kazakhstan=5, Kyrgyzstan=6, Uzbekistan=5, Tajikistan=5, India=5, China=8, Mongolia=8,
          Philippines=8, Singapore=8, Thailand=7, Indonesia=7, Japan=9, Australia=10, Guam=10, Cameroon=1, Nigeria=1, Morocco=0)
HP.update({'United Kingdom': 0, 'Northern Ireland': 0, 'Republic of Ireland': 0, 'South Korea': 9, 'New Zealand': 12, 'Czech Republic': 1, 'South Africa': 2, 'United Arab Emirates': 4, 'Saudi Arabia': 3, 'Qatar': 3, 'Dominican Republic': -4, 'Puerto Rico': -4})
IS = {'England': 'United Kingdom', 'Scotland': 'United Kingdom', 'Wales': 'United Kingdom', 'Northern Ireland': 'United Kingdom', 'Ireland': 'Ireland', 'Russia': 'Russia'}
for x in F:
    x['s'] = str(x['f']); x['z'] = ALT.get(x['ciudad'], 0) if x['ciudad'] in ALT else 0
    v = HP.get(x['pais']); x['dh'] = [None, None]
    if v is not None:
        for k in (0, 1):
            h = HP.get(x['nac'][k])
            if h is not None: d = abs(v - h); x['dh'][k] = min(d, 24 - d)
    x['loc'] = [None if not n else (n == x['pais'] or IS.get(n) == x['pais']) for n in x['nac']]
    P = x['prev']; x['paro'] = [(x['f'] - p[-1]['f']).days if p else None for p in P]
    x['luch'] = [sum(h['td'] for h in p) / max(1, sum(h['dur'] for h in p)) * 900 if len(p) >= 2 else None for p in P]
# ---------- (1) ganador
c = ('2020-01-01', '2023-01-01'); G = [x for x in F if None not in x['ci'] and x['res'] in 'WL']
E = Estudio('UFC ganador al cierre', c); Epe = Estudio('UFC ganador, peor cuota', c)
def gana(x, k): return x['res'] == ('W' if k == 0 else 'L')
def add(fam, et, sel):
    for E_, i in ((E, 1), (Epe, 0)): E_.anadir(fam, et, [(x['s'], x['id'], 1, x['ci'][k][i] if gana(x, k) else 0) for x in G for k in sel(x) if (x['ci'][k][1] < 12)])
def uno(cond):   # luchador que cumple y el rival no
    return lambda x: [k for k in (0, 1) if cond(x, k) and not cond(x, 1 - k)]
def ambos(fam, et, cond): u = uno(cond); add(fam, et + ' → a favor', u); add(fam, et + ' → en contra', lambda x: [1 - k for k in u(x)])
fav = lambda x, k: x['ci'][k][1] < x['ci'][1 - k][1]
def favno(fam, et, fil): add(fam, et + ' → favorito', lambda x: [k for k in (0, 1) if fil(x) and fav(x, k)]); add(fam, et + ' → no favorito', lambda x: [k for k in (0, 1) if fil(x) and fav(x, 1 - k)])
for d, n in ((14, '≤14 días'), (30, '≤30 días'), (9999, 'cualquier aviso')): ambos('U1 sustituto', n, lambda x, k, d=d: x['sus'][k] is not None and x['sus'][k] <= d)
ambos('U2 peso fallado', 'falla el peso', lambda x, k: x['peso'][k])
favno('U3 altitud ≥1.200 m', 'altitud', lambda x: x['z'] >= 1200); favno('U3 altitud ≥1.200 m', '≥1.600 m', lambda x: x['z'] >= 1600)
ambos('U3 altitud ≥1.200 m', 'más joven ≥4 años', lambda x, k: x['z'] >= 1200 and None not in x['edad'] and x['edad'][1 - k] - x['edad'][k] >= 4)
for a, b in ((5, 2), (7, 3), (9, 5)): ambos('U4 huso', f'viene de ≥{a} h y el rival de ≤{b} h', lambda x, k, a=a, b=b: x['dh'][k] is not None and x['dh'][1 - k] is not None and x['dh'][k] >= a and x['dh'][1 - k] <= b)
ambos('U5 público local', 'local fuera de EE. UU.', lambda x, k: x['pais'] != 'USA' and x['loc'][k] and None not in x['loc']); ambos('U5 público local', 'estadounidense en EE. UU.', lambda x, k: x['pais'] == 'USA' and x['loc'][k] and None not in x['loc']); ambos('U5 público local', 'local en Brasil o México', lambda x, k: x['pais'] in ('Brazil', 'Mexico') and x['loc'][k] and None not in x['loc'])
favno('U6 Apex', 'jaula pequeña', lambda x: x['apex'])
ambos('U6 Apex', '≥8 cm más alto', lambda x, k: x['apex'] and None not in x['alt'] and x['alt'][k] - x['alt'][1 - k] >= 8); ambos('U6 Apex', '≥8 cm más envergadura', lambda x, k: x['apex'] and None not in x['env'] and x['env'][k] - x['env'][1 - k] >= 8)
ambos('U6 Apex', 'luchador (≥2,5 derribos/15 min más)', lambda x, k: x['apex'] and None not in x['luch'] and x['luch'][k] - x['luch'][1 - k] >= 2.5)
ambos('U7 debutante que viaja', 'debut y ≥6 h', lambda x, k: not x['prev'][k] and x['dh'][k] is not None and x['dh'][k] >= 6); ambos('U7 debutante que viaja', 'debut (rival con ≥3)', lambda x, k: not x['prev'][k] and len(x['prev'][1 - k]) >= 3 and x['dh'][k] is not None and x['dh'][k] < 6)
print('combates con cierre', len(G)); E.cerrar(True, sys.argv[2] + '_ganador.json'); Epe.cerrar(False)
# ---------- (2) total de asaltos
T = [x for x in F if x.get('tot') and x['dur'] and x['fin'] in ('decision', 'ko_tko', 'submission') and 1.2 < x['tot'][1] < 6 and 1.2 < x['tot'][2] < 6]
c = cortes([x['s'] for x in T]); E = Estudio('UFC total de asaltos', c)
sec = lambda x: 0 if x['dur'] > x['tot'][0] * 300 else 1
def tot(fam, et, fil):
    for i, n in ((0, 'Más'), (1, 'Menos')): E.anadir(fam, f'{et} → {n}', [(x['s'], x['s'], 1, x['tot'][1 + i] if sec(x) == i else 0) for x in T if fil(x)])
pm = lambda x: (1 / x['tot'][1]) / (1 / x['tot'][1] + 1 / x['tot'][2])
tot('D1 precio', 'todos', lambda x: True)
for a, b in ((0, .45), (.45, .55), (.55, .65), (.65, 1)): tot('D1 precio', f'P(Más) {a}-{b}', lambda x: a <= pm(x) < b)
for l in (1.5, 2.5, 3.5, 4.5): tot('D1 línea', f'línea {l}', lambda x: x['tot'][0] == l)
tot('D2 jaula pequeña', 'Apex', lambda x: x['apex']); tot('D2 jaula pequeña', 'Apex, peso medio o más', lambda x: x['apex'] and x['div'] in ('middleweight', 'lightheavyweight', 'heavyweight')); tot('D2 jaula pequeña', 'jaula grande', lambda x: x['apex'] is False)
tot('D3 altitud', '≥1.200 m', lambda x: x['z'] >= 1200)
tot('D4 sustituto o peso', 'sustituto ≤14 d', lambda x: any(s is not None and s <= 14 for s in x['sus'])); tot('D4 sustituto o peso', 'sustituto ≤30 d', lambda x: any(s is not None and s <= 30 for s in x['sus'])); tot('D4 sustituto o peso', 'peso fallado', lambda x: any(x['peso']))
tot('D5 división', 'pesado', lambda x: x['div'] == 'heavyweight'); tot('D5 división', 'pesado o semipesado', lambda x: x['div'] in ('heavyweight', 'lightheavyweight')); tot('D5 división', 'mujeres', lambda x: x['div'].startswith('womens')); tot('D5 división', 'mosca/gallo hombres', lambda x: x['div'] in ('flyweight', 'bantamweight'))
tot('D6 guardia', 'zurdo contra diestro', lambda x: set(x['guardia']) == {'Southpaw', 'Orthodox'})
ed = lambda x: None not in x['edad']
tot('D7 edad', 'los dos ≥35', lambda x: ed(x) and min(x['edad']) >= 35); tot('D7 edad', 'los dos ≤28', lambda x: ed(x) and max(x['edad']) <= 28); tot('D7 edad', 'diferencia ≥8', lambda x: ed(x) and abs(x['edad'][0] - x['edad'][1]) >= 8)
tot('D8 inactividad y debut', 'uno ≥365 d', lambda x: any(p and p >= 365 for p in x['paro'])); tot('D8 inactividad y debut', 'algún debutante', lambda x: any(not p for p in x['prev'])); tot('D8 inactividad y debut', 'viene de KO', lambda x: any(p and p[-1]['fin'] == 'ko_tko' and not p[-1]['g'] for p in x['prev']))
tot('D10 cartel', '5 asaltos', lambda x: x['rds'] == 5); tot('D10 cartel', 'viaje ≥7 h de uno', lambda x: any(d is not None and d >= 7 for d in x['dh']))
# D9 modelo con datos solo anteriores a cada año: P(duración > línea)
import numpy as np
from sklearn.linear_model import LogisticRegression
DV = ['flyweight', 'bantamweight', 'featherweight', 'lightweight', 'welterweight', 'middleweight', 'lightheavyweight', 'heavyweight', 'womensstrawweight', 'womensflyweight', 'womensbantamweight', 'womensfeatherweight']
def rasgos(x):
    v = [float(x['div'] == d) for d in DV] + [float(x['rds'] == 5), float(bool(x['apex']))]
    a = []
    for k in (0, 1):
        p = x['prev'][k]; n = len(p); fg = sum(h['g'] and h['fin'] != 'decision' for h in p); fp = sum((not h['g']) and h['fin'] != 'decision' for h in p); du = sum(min(h['dur'], 900) for h in p)
        a.append([(fg + 1.0) / (n + 4), (fp + 1.0) / (n + 4), (du + 4 * 620) / (n + 4) / 900, min(n, 15) / 15, ((x['edad'][k] or 31) - 31) / 5, sum(h['sig'] + h['rec'] for h in p) / max(300, sum(h['dur'] for h in p)) * 60 / 8])
    v += [a[0][i] + a[1][i] for i in range(6)] + [max(a[0][0] * a[1][1], a[1][0] * a[0][1])]
    q = [c_[1] for c_ in x['ci']] if None not in x['ci'] else None
    return v + [abs(math.log(q[0] / q[1])) if q else 0.0, float(q is None)]
R = [x for x in F if x['dur'] and x['fin'] in ('decision', 'ko_tko', 'submission')]; X = np.array([rasgos(x) for x in R]); D = np.array([x['dur'] for x in R]); A = np.array([x['f'].year for x in R]); pos = {id(x): i for i, x in enumerate(R)}
MOD = {}
def modelo(anio, seg, r5):
    k = (anio, seg, r5)
    if k not in MOD:
        m = (A < anio) & (A >= 2014) & ((D >= 0) if seg <= 750 else (X[:, 12] == 1)); y = D[m] > seg
        MOD[k] = LogisticRegression(C=0.3, max_iter=2000).fit(X[m], y)
    return MOD[k]
for x in T: x['pmod'] = modelo(x['f'].year, x['tot'][0] * 300, x['rds'] == 5).predict_proba(X[pos[id(x)]][None])[0, 1]
def br(p): return sum((p(x) - (sec(x) == 0)) ** 2 for x in T if x['s'] < c[1]) / sum(x['s'] < c[1] for x in T)
print(f'\ntotales con precio {len(T)} ({T[0]["s"]}…{T[-1]["s"]}) cortes {c} · Brier hasta ELEGIR: mercado {br(pm):.4f} modelo {br(lambda x: x["pmod"]):.4f} media {br(lambda x: (pm(x) + x["pmod"]) / 2):.4f}')
for u in (.0, .03, .06, .1):
    for i, n in ((0, 'Más'), (1, 'Menos')): E.anadir('D9 modelo de duración ' + n, f'ventaja ≥{u}', [(x['s'], x['s'], 1, x['tot'][1 + i] if sec(x) == i else 0) for x in T if (x['pmod'] if i == 0 else 1 - x['pmod']) - 1 / x['tot'][1 + i] >= u])
E.cerrar(True, sys.argv[2] + '_totales.json')
pickle.dump([(x['id'], x['s'], x['n'], x.get('pmod')) for x in T], open(sys.argv[2] + '_pmod.pkl', 'wb'))
