"""Polymarket (operaciones reales de tomador): UFC ganador, total de asaltos, distancia y método, y dardos. Precio = última COMPRA real del lado en las 24 h
previas al inicio del cartel (−10 min; hora de Polymarket o, si falta, 3 h antes del final del mercado) + 0,01 + comisión del mercado (rate 0,05 si la cobra).
Uso: python3 -I poly_ind.py <poly_ops.jsonl.gz> <ufc.pkl> <salida>"""
import sys, os, json, gzip, re, pickle, collections, time
from datetime import date, timedelta
A = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, A)
from comun import Estudio, cortes
from tabla_norm import norm
S = {m['cid']: m for m in json.load(gzip.open(f'{A}/poly_sel.json.gz', 'rt'))}
F = pickle.load(open(sys.argv[2], 'rb')); PF = collections.defaultdict(list)
for x in F: PF[x['f']].append(x)
ap = lambda n: norm(n).split()[-1] if norm(n) else '?'
def busca(t, txt):
    d0 = date.fromtimestamp(t); q = ' ' + norm(txt) + ' '
    for d in (0, -1, 1):
        for x in PF.get(d0 + timedelta(days=d), []):
            if all(f' {ap(n)} ' in q for n in x['n']): return x
G = collections.defaultdict(list); ini = {}; n = 0; OPS = {}
for l in gzip.open(sys.argv[1], 'rt'):
    r = json.loads(l); OPS[r['cid']] = r
for cid, r in OPS.items():
    m = S[cid]; m['x'] = busca(m['gi'], ' '.join([m['t'] or '', m['q'] or ''] + [str(z) for z in m['lados']])) if m['d'] == 'ufc' else None
    if m['x'] and m['gi0']: ini[m['x']['f']] = min(ini.get(m['x']['f'], 9e18), m['gi0'])
R = []; inc = 0
for cid, r in OPS.items():
    m = S[cid]; x = m['x']
    if m['d'] == 'ufc' and not x: continue
    t0 = (ini.get(x['f']) if x else m['gi']) or (m['gi'] - 3 * 3600); lim = t0 - m['gi'] - 600; pr = [None, None]
    if not r['ok']: inc += 1; continue
    for dt, sd, oi, p, sz in r['t']:
        if sd == 'B' and lim - 24 * 3600 <= dt <= lim and (pr[oi] is None or dt >= pr[oi][0]): pr[oi] = (dt, p)
    cu = [None if not q or not .05 <= q[1] <= .95 else q[1] + .01 + (.05 * q[1] * (1 - q[1]) if m['fee'] else 0) for q in pr]
    if any(cu) and None not in m['res']: R.append(dict(m=m, x=x, f=str(x['f']) if x else time.strftime('%F', time.gmtime(m['gi'])), g=x['id'] if x else m['ev'], c=cu, v=m['res'], p=[q and q[1] for q in pr]))
print('mercados con operaciones', len(OPS), '· sin llegar al principio de la ventana (se descartan)', inc, '· con precio', len(R), collections.Counter((r['m']['d'], r['m']['mt']) for r in R).most_common(12))
U = [r for r in R if r['m']['d'] == 'ufc']; mal = [r for r in U if r['m']['mt'] == 'ufc_go_the_distance' and r['v'][0] in (0, 1) and (r['x']['fin'] == 'decision') != (r['v'][0] == 1)]; print('descuadres distancia', len(mal))
def par(E, fam, et, L, n=('Sí', 'No')):
    for i in (0, 1): E.anadir(fam, f'{et} → {n[i]}', [(r['f'], r['g'], r['c'][i], r['v'][i]) for r in L if r['c'][i]])
ed = lambda x: None not in x['edad']; paro = lambda x: [(x['f'] - p[-1]['f']).days if p else None for p in x['prev']]
FI = [('D1 base', 'todos', lambda x: True), ('D2 Apex', 'Apex', lambda x: x['apex']), ('D2 Apex', 'jaula grande', lambda x: x['apex'] is False), ('D4 sustituto/peso', 'sustituto ≤30 d o peso', lambda x: any(x['peso']) or any(s is not None and s <= 30 for s in x['sus'])), ('D5 división', 'pesado o semipesado', lambda x: x['div'] in ('heavyweight', 'lightheavyweight')),
      ('D5 división', 'mujeres', lambda x: x['div'].startswith('womens')), ('D6 guardia', 'zurdo-diestro', lambda x: set(x['guardia']) == {'Southpaw', 'Orthodox'}), ('D7 edad', 'los dos ≥34', lambda x: ed(x) and min(x['edad']) >= 34), ('D7 edad', 'diferencia ≥8', lambda x: ed(x) and abs(x['edad'][0] - x['edad'][1]) >= 8),
      ('D8 inactividad/debut', 'uno ≥365 d', lambda x: any(p and p >= 365 for p in paro(x))), ('D8 inactividad/debut', 'debutante', lambda x: any(not p for p in x['prev']))]
P = [r for r in U if r['m']['mt'] not in (None, 'moneyline', 'parlays')]; c = cortes(sorted({r['g']: r['f'] for r in P}.values())); E = Estudio('UFC duración y método (Polymarket)', c); print('peleas con duración/método', len({r['g'] for r in P}), 'cortes', c)
q = lambda r: r['m']['q'] or ''
MK = [('distancia', [r for r in P if r['m']['mt'] == 'ufc_go_the_distance']), ('KO (pelea)', [r for r in P if re.search('the fight be won by KO', q(r))]), ('sumisión (pelea)', [r for r in P if re.search('the fight be won by sub', q(r), re.I)]),
      ('KO (luchador)', [r for r in P if r['m']['mt'] == 'ufc_method_of_victory' and 'the fight' not in q(r) and re.search('KO', q(r))]), ('sumisión (luchador)', [r for r in P if r['m']['mt'] == 'ufc_method_of_victory' and 'the fight' not in q(r) and re.search('sub', q(r), re.I)]), ('decisión (luchador)', [r for r in P if r['m']['mt'] == 'ufc_method_of_victory' and 'the fight' not in q(r) and re.search('decision', q(r), re.I)])] + [(f'total {l}', [r for r in P if r['m']['mt'] == 'totals' and r['m']['l'] == l]) for l in (.5, 1.5, 2.5, 3.5, 4.5)]
pp = lambda r: r['p'][0] or 1 - r['p'][1]
for nom, L in MK:
    for fam, et, fil in FI: par(E, f'{fam} · {nom}', et, [r for r in L if fil(r['x'])], ('Más', 'Menos') if 'total' in nom else ('Sí', 'No'))
    for a, z in ((.05, .15), (.15, .3), (.3, .5), (.5, .7), (.7, .95)): par(E, f'D1 tramo · {nom}', f'{a}-{z}', [r for r in L if a <= pp(r) < z])
E.cerrar(False, sys.argv[3] + '_poufc.json')
for v in sorted([v for v in E.V if v['eval']], key=lambda v: -min(v['R'][0][2], v['R'][1][2]))[:6]: print('   cerca:', v['fam'], v['var'], [(r[0], round(100 * r[1], 1), round(r[2], 2)) for r in v['R'][:2]])
# ganador
L = []
for r in U:
    if r['m']['mt'] not in ('moneyline', None): continue
    ns = [ap(n) for n in r['x']['n']]; la = [ap(str(z)) for z in r['m']['lados']]
    if set(la) == set(ns) and ns[0] != ns[1]: L.append(dict(r, k=[ns.index(la[0]), ns.index(la[1])]))
c = cortes(sorted({r['g']: r['f'] for r in L}.values())); E = Estudio('UFC ganador (Polymarket)', c); print('\npeleas con ganador', len({r['g'] for r in L}), 'cortes', c)
def lad(fam, et, cond):
    for i, n in ((0, 'a favor'), (1, 'en contra')):
        E.anadir(fam, f'{et} → {n}', [(r['f'], r['g'], r['c'][j], r['v'][j]) for r in L for s in (0, 1) if cond(r['x'], r['k'][s]) and not cond(r['x'], 1 - r['k'][s]) for j in [s if i == 0 else 1 - s] if r['c'][j]])
lad('U1 sustituto', '≤30 días', lambda x, k: x['sus'][k] is not None and x['sus'][k] <= 30); lad('U1 sustituto', 'cualquier aviso', lambda x, k: x['sus'][k] is not None); lad('U2 peso fallado', 'falla', lambda x, k: x['peso'][k])
lad('U5 público local', 'local fuera de EE. UU.', lambda x, k: x['pais'] not in ('USA', '') and x['nac'][k] == x['pais'] and None not in x['nac'])
lad('U6 Apex', '≥8 cm más alto', lambda x, k: x['apex'] and None not in x['alt'] and x['alt'][k] - x['alt'][1 - k] >= 8)
lad('U8 edad', '≥5 años más joven', lambda x, k: ed(x) and x['edad'][1 - k] - x['edad'][k] >= 5); lad('U8 inactividad', '≥365 d y el rival no', lambda x, k: (paro(x)[k] or 0) >= 365)
for a, z in ((.05, .2), (.2, .35), (.35, .5), (.5, .65), (.65, .8), (.8, .95)): E.anadir('D1 precio', f'{a}-{z}', [(r['f'], r['g'], r['c'][j], r['v'][j]) for r in L for j in (0, 1) if r['c'][j] and a <= r['p'][j] < z])
E.cerrar(True, sys.argv[3] + '_poml.json')
# dardos y boxeo: ganador por tramo de precio, orden del cartel y partidos del mismo día
print('\nsin ninguna operación en la ventana', collections.Counter(S[c]['d'] for c, r in OPS.items() if not r['t']), 'de', collections.Counter(m['d'] for m in S.values()))
for ds, nom in (({'darts', 'dardos', 'modus'}, 'Dardos'), ({'boxing', 'boxeo'}, 'Boxeo')):
    L = [r for r in R if r['m']['d'] in ds and r['m']['mt'] in (None, 'moneyline') and not {norm(str(z)) for z in r['m']['lados']} & {'yes', 'no', 'over', 'under'}]
    print(nom, 'mercados de ganador con precio', len(L))
    if len(L) < 40: continue
    c = cortes([r['f'] for r in L]); print('cortes', c); E = Estudio(nom + ' ganador (Polymarket)', c); J = collections.defaultdict(list)
    for r in sorted(L, key=lambda r: r['m']['gi']):
        n = [norm(str(z)) for z in r['m']['lados']]; r['hoy'] = [sum(r['m']['gi'] - 14 * 3600 < t < r['m']['gi'] for t in J[k]) for k in n]
        for k in n: J[k].append(r['m']['gi'])
    for a, z in ((.05, .25), (.25, .4), (.4, .5), (.5, .6), (.6, .75), (.75, .95)): E.anadir('S0 precio', f'{a}-{z}', [(r['f'], r['g'], r['c'][j], r['v'][j]) for r in L for j in (0, 1) if r['c'][j] and a <= r['p'][j] < z])
    for j, n in ((0, 'primero'), (1, 'segundo')): E.anadir('S3 orden del cartel', n, [(r['f'], r['g'], r['c'][j], r['v'][j]) for r in L if r['c'][j]])
    for i, n in ((0, 'a favor'), (1, 'en contra')): E.anadir('S2 mismo día', 'más partidos hoy que el rival → ' + n, [(r['f'], r['g'], r['c'][j], r['v'][j]) for r in L for s in (0, 1) if r['hoy'][s] > r['hoy'][1 - s] for j in [s if i == 0 else 1 - s] if r['c'][j]])
    E.cerrar(True, f'{sys.argv[3]}_{nom}.json')
