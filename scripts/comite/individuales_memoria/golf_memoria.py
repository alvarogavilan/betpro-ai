"""Golf (Kalshi 2026, operaciones reales; historia ESPN 2023-26): memoria de campo, del propio torneo y de cada jugador; semanas seguidas, cambio de continente y resaca.
Reutiliza la carga de ../individuales/golf_ind.py (hasta los duelos). Uso: python3 -I golf_memoria.py <dir golf-olas-datos> [salida.pkl]"""
import sys, os, pickle, collections, re
AQ = os.path.dirname(os.path.abspath(__file__)); IND = os.path.join(AQ, '..', 'individuales', 'golf_ind.py')
SAL_ = sys.argv[2] if len(sys.argv) > 2 else None; _s = open(IND).read().split('# ---------- 1) duelos')[0]; __file__ = os.path.abspath(IND); exec(compile(_s, IND, 'exec'))
sys.path.insert(0, AQ); import base as B_; from base import memoria, cortes
class Estudio(B_.Estudio): pass
CONT = lambda p: None if not p else 'AM' if p in ('USA', 'Canada', 'Mexico', 'Bermuda', 'Dominican Republic', 'Puerto Rico', 'Bahamas') else 'EU' if p in ('England', 'Scotland', 'Ireland', 'Northern Ireland', 'Wales', 'France', 'Germany', 'Spain', 'Italy', 'Switzerland', 'Denmark', 'Sweden', 'Netherlands', 'Belgium', 'Austria', 'Czech Republic', 'Czechia', 'United Kingdom', 'Turkey', 'Turkiye', 'Portugal', 'Norway') else 'RE'
# ---- rasgos previos por torneo y jugador
CC = collections.defaultdict(lambda: collections.defaultdict(list)); UL = collections.defaultdict(list); CP = collections.defaultdict(list)
for I in TT:
    e = I['e']; pa = ((I['cur'].get(I['cid']) or {}).get('dir') or {}).get('country'); I['cont'] = CONT(pa); I['camp'] = {}; I['seg'] = {}; I['desc'] = {}; I['viaje'] = {}; I['res5'] = {}
    I['hc'] = [x for t, x in CP[I['cid']] if t < I['t0'] - 60 * 86400]   # golpes de media sobre par del campo en ediciones anteriores
    for j in e['jug']:
        p = j[0]; h = [r for t, r in CC[I['cid']][p] if t < I['t0'] - 60 * 86400]; I['camp'][p] = sum(h) / (len(h) + 8) if len(h) >= 4 else None
        u = [x for x in UL[p] if x[0] < I['t0'] - 2 * 86400]; n = 0; t = I['t0']
        for x in reversed(u):
            if t - x[0] <= 8.5 * 86400: n += 1; t = x[0]
            else: break
        I['seg'][p] = n + 1; I['desc'][p] = (I['t0'] - u[-1][0]) / 86400 if u and I['t0'] - u[-1][0] < 180 * 86400 else None
        r = u[-1] if u and I['t0'] - u[-1][0] <= 9 * 86400 else None; I['viaje'][p] = bool(r and r[1] and I['cont'] and r[1] != I['cont']); I['res5'][p] = bool(r and r[2] and r[2] <= 5)
    for j in e['jug']: UL[j[0]].append((I['t0'], I['cont'], j[2] if isinstance(j[2], int) else None))
    for (p, per), r in I['res'].items(): CC[I['cid']][p].append((I['t0'] + per * 86400, r - I['niv'].get(p, 0)))
    pr = (I['cur'].get(I['cid']) or {}).get('par'); v = collections.defaultdict(list)
    for (p, per), x in I['val'].items(): v[per].append(x)
    if pr:
        for per, x in v.items():
            if len(x) >= 30: CP[I['cid']].append((I['t0'], media(x) - pr))
print('torneos', len(TT), 'con edición anterior en el campo', sum(bool(I['hc']) for I in TT), 'continente', collections.Counter(I['cont'] for I in TT))
T0 = lambda I: min(t for (p, r), t in I['tee'].items() if r == 1 and t) - 600
# ---- mercados por jugador, precio anterior a la primera salida
M_ = []; falla = collections.Counter()
for serie, tour, tipo in (('KXPGAMAKECUT', 'pga', 'corte'), ('KXDPWORLDTOURMAKECUT', 'eur', 'corte'), ('KXPGATOP20', 'pga', 'top 20'), ('KXDPWTTOP20', 'eur', 'top 20'), ('KXPGATOP10', 'pga', 'top 10'), ('KXDPWTTOP10', 'eur', 'top 10'), ('KXPGATOP5', 'pga', 'top 5'), ('KXPGAR1TOP10', 'pga', 'R1 top 10')):
    for f, ms in leer(serie):
        for x in ms:
            I, q = torneo(ts(x['close_time']), [x.get('yes_sub_title')], tour)
            if not I: falla[serie] += 1; continue
            if not any(r == 1 for (p, r) in I['tee']): continue
            t = T0(I); si, no = precio(x['trades'], t, True, 72), precio(x['trades'], t, False, 72)
            if si or no: M_.append(dict(d=D(t), g=I['id'], I=I, p=q[0], tipo=tipo, si=si, no=no, y=float(x['settlement_value_dollars'] or 0)))
# ---- duelos de una ronda
DU = []
for serie, tour in (('KXPGAH2H', 'pga'), ('KXPGA3BALL', 'pga'), ('KXDPWTH2H', 'eur'), ('KXDPWT3BALL', 'eur')):
    for f, ms in leer(serie):
        m = re.search(r'the (\w+) round', ms[0].get('title') or ''); R = ORD.get(m.group(1)) if m else 0
        ns = [re.match(r'Will (?:the )?(.+?) win the' if 'BALL' in serie else r'Will (?:the )?(.+?) beat ', x['title']) for x in ms]
        if not all(ns) or len(ms) not in (2, 3) or R is None: continue
        I, q = torneo(ts(ms[0].get('close_time')), [n.group(1) for n in ns], tour)
        if not I: continue
        te = [I['tee'].get((p, R or 1)) for p in q]
        if None in te: continue
        t = min(te) - 600; DU.append(dict(d=D(t), g=I['id'] + str(R), I=I, R=R, k=len(ms), L=[dict(p=p, pr=precio(x['trades'], t), y=float(x['settlement_value_dollars'])) for x, p in zip(ms, q)]))
DU = [x for x in DU if any(l['pr'] for l in x['L'])]; print('mercados por jugador', len(M_), collections.Counter(x['tipo'] for x in M_), 'duelos', len(DU), 'sin torneo', dict(falla)); V = []
def bet(x, si, c=None): p = x['si'] if si else x['no']; return (x['d'], x['g'], coste(p) if p else None, x['y'] if si else 1 - x['y'], c or x['p'])
C = {'G1 memoria de campo ≥0,3': (lambda I, p: I['camp'].get(p) is not None and I['camp'][p] <= -.3, lambda I, p: I['camp'].get(p) is not None and I['camp'][p] >= .3), 'G1 memoria de campo ≥0,6': (lambda I, p: I['camp'].get(p) is not None and I['camp'][p] <= -.6, lambda I, p: I['camp'].get(p) is not None and I['camp'][p] >= .6)}
FI = {'G5 ≥4 semanas seguidas': lambda I, p: I['seg'].get(p, 0) >= 4, 'G5 ≥6 semanas seguidas': lambda I, p: I['seg'].get(p, 0) >= 6, 'G5 vuelve tras ≥3 semanas': lambda I, p: I['desc'].get(p) is not None and I['desc'][p] >= 21, 'G6 viene de otro continente': lambda I, p: I['viaje'].get(p, False), 'G7 resaca de top 5': lambda I, p: I['res5'].get(p, False)}
for tipo in ('corte', 'top 20', 'top 10', 'top 5', 'R1 top 10'):
    L = sorted((x for x in M_ if x['tipo'] == tipo), key=lambda x: (x['d'], x['g'], x['p'])); E = Estudio('Golf ' + tipo, cortes([x['d'] for x in L]))
    for n, (a, b) in C.items(): E.add('G1 memoria de campo', n + ' bueno → Sí', [bet(x, True) for x in L if a(x['I'], x['p'])]); E.add('G1 memoria de campo', n + ' malo → No', [bet(x, False) for x in L if b(x['I'], x['p'])])
    for n, f in FI.items():
        for si in (True, False): E.add(n[:2] + ' ' + n[3:28], n[3:] + (' → Sí' if si else ' → No'), [bet(x, si) for x in L if f(x['I'], x['p'])])
    pj = lambda x: (x['si'] - .01) if x['si'] else 1 - x['no'] + .01; me = memoria(L, lambda x: x['p'], lambda x: x['y'] - pj(x), nmin=5)
    for u in (.03, .06):
        for s in (1, -1): E.add('G4 memoria del jugador' + (' · CONTRA' if s < 0 else ''), f'memoria ≥{u}', [bet(x, m * s > 0) for x, m in zip(L, me) if m is not None and abs(m) >= u])
    E.cerrar(); V.append((tipo, E.V, E.c))
E = Estudio('Golf duelos de una ronda', cortes([x['d'] for x in DU]))
def du(sel): return [(x['d'], x['g'], coste(l['pr']) if l['pr'] else None, l['y'], l['p']) for x in DU for l in sel(x)]
for u in (.3, .6, 1.):
    def s(x, sg):
        v = [x['I']['camp'].get(l['p']) for l in x['L']]
        if None in v: return []
        i = min(range(len(v)), key=lambda k: v[k] * sg); return [x['L'][i]] if min(v[k] * sg for k in range(len(v)) if k != i) - v[i] * sg >= u else []
    E.add('G1 memoria de campo', f'mejor en este campo por ≥{u}', du(lambda x: s(x, 1))); E.add('G1 memoria de campo', f'peor en este campo por ≥{u} (control)', du(lambda x: s(x, -1)))
for n, f in FI.items():
    for si in (True, False): E.add(n[:2] + ' ' + n[3:28], n[3:] + (' → a favor' if si else ' → en contra'), du(lambda x: (lambda q: [] if len({*q}) < 2 else [l for l, z in zip(x['L'], q) if z == si])([f(x['I'], l['p']) for l in x['L']])))
E.cerrar(); V.append(('duelos', E.V, E.c))
# ---- golpes de ronda
Q = []
for f, ms in leer('KXPGAROUNDSCORE'):
    for x in ms:
        m = re.match(r'Will (.+?) shoot under ([\d.]+) in Round (\d)', x['title'])
        if not m: continue
        R = int(m.group(3)); I, q = torneo(ts(x['close_time']), [m.group(1)], 'pga')
        if not I or not I['tee'].get((q[0], R)): continue
        t = I['tee'][(q[0], R)] - 600; si, no = precio(x['trades'], t), precio(x['trades'], t, False)
        if not si and not no: continue
        pr = (I['cur'].get(I['cid']) or {}).get('par'); esp = pr + media(I['hc']) + I['niv'].get(q[0], 0) if pr and len(I['hc']) >= 3 else None
        Q.append(dict(d=D(t), g=I['id'] + str(R), I=I, p=q[0], si=si, no=no, y=float(x['settlement_value_dollars']), l=float(m.group(2)), esp=esp, R=R))
Q.sort(key=lambda x: (x['d'], x['g'])); E = Estudio('Golf golpes de ronda', cortes([x['d'] for x in Q])); pj = lambda x: (x['si'] - .01) if x['si'] else 1 - x['no'] + .01
for k, n in ((20, 'k 20'),):
    me = memoria(Q, lambda x: x['I']['id'], lambda x: x['y'] - pj(x), k=k, nmin=10)
    for u in (.03, .06, .12):
        for s in (1, -1): E.add('G2 memoria del torneo' + (' · CONTRA' if s < 0 else ''), f'memoria ≥{u}', [bet(x, m * s > 0, x['I']['id']) for x, m in zip(Q, me) if m is not None and abs(m) >= u])
me = memoria(Q, lambda x: x['p'], lambda x: x['y'] - pj(x), nmin=5)
for u in (.03, .06):
    for s in (1, -1): E.add('G4 memoria del jugador' + (' · CONTRA' if s < 0 else ''), f'memoria ≥{u}', [bet(x, m * s > 0) for x, m in zip(Q, me) if m is not None and abs(m) >= u])
for u in (.5, 1., 1.5):
    E.add('G3 dificultad del campo', f'fácil: esperado ≤ línea −{u} → por debajo', [bet(x, True, x['I']['cid']) for x in Q if x['esp'] is not None and x['esp'] - x['l'] <= -u]); E.add('G3 dificultad del campo', f'difícil: esperado ≥ línea +{u} → por encima', [bet(x, False, x['I']['cid']) for x in Q if x['esp'] is not None and x['esp'] - x['l'] >= u])
for n, f in FI.items():
    for si in (True, False): E.add(n[:2] + ' ' + n[3:28], n[3:] + (' → por debajo' if si else ' → por encima'), [bet(x, si) for x in Q if f(x['I'], x['p'])])
E.cerrar(); V.append(('golpes', E.V, E.c))
if SAL_: pickle.dump([(n, [{k: v[k] for k in v} for v in VV], c) for n, VV, c in V], open(SAL_, 'wb'))
