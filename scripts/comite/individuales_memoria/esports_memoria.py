"""Esports (Polymarket, operaciones reales): memoria por torneo, juego×formato, equipo, pareja, hora y línea en todos los mercados previos, mapa 2 tras mapa 1 y carga de partidos.
Uso: MESA_DATOS=<dir> python3 -I esports_memoria.py [salida.pkl]"""
import sys, os, re, time, pickle, collections
AQ = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [AQ, os.path.join(AQ, '..', 'mesa_esports')]
import numpy as np, pandas as pd
from comun import Ops, nn, DAT
from protocolo import CORTE, coste
from base import *
JU = {'counter-strike': 'cs2', 'dota-2': 'dota2', 'league-of-legends': 'lol', 'valorant': 'val', 'rainbow-six-siege': 'r6', 'honor-of-kings': 'hok', 'mobile-legends-bang-bang': 'mlbb', 'overwatch': 'ow', 'starcraft-2': 'sc2', 'call-of-duty': 'cod', 'rocket-league': 'rl'}
_, ES, _ = pickle.load(open(f'{DAT}/cat.pkl', 'rb')); R = []
for e in ES:
    if e['serie'] not in JU or not e['partido'] or not e['ini'] or e['ini'] >= CORTE: continue
    bo = re.search(r'\(BO(\d)\)', e['t']); tor = e['t'].split(' - ', 1)[1] if ' - ' in e['t'] else None
    for x in e['m']:
        q = str(x['q']); mt = x['mt']; L = x['lados']; n = re.search(r'(?:Map|Game) (\d)', q); n = n[1] if n else ''
        if mt == 'moneyline' and 'win 2-0' not in q and L[0] not in ('Yes', 'No', 'Over') and re.search(r'BO\d', q + e['t']): T = 'serie'
        elif mt == 'child_moneyline' and n in '12' and n and 'Winner' in q: T = 'mapa' + n
        elif mt == 'totals' and x['l']: T = 'total mapas'
        elif mt == 'map_handicap': T = 'hándicap mapas'
        elif mt == 'kill_over_under_game' and x['l']: T = 'kills'
        elif mt.startswith('round_over_under_game') if mt else False: T = 'rondas'
        elif mt.startswith('round_handicap_game') if mt else False: T = 'hándicap rondas'
        elif mt == 'first_blood_game': T = 'primera sangre'
        else: continue
        y = x['res'][0]
        if y not in (0, 1): continue
        R.append((e['ev'], JU[e['serie']], int(bo[1]) if bo else 0, tor, x['gi'] or e['ini'], T, n, x['l'], x['id'], L[0], L[1], y))
del ES
D = pd.DataFrame(R, columns='ev j bo tor ini T n l id a b y'.split()).drop_duplicates('id'); O = Ops(); t = D.ini.values - 60
D['pa'], _ = O.antes(D.id.values, 0, t, t - 21600); D['pb'], _ = O.antes(D.id.values, 1, t, t - 21600)
D['p'] = np.where(D.pa.notna() & D.pb.notna(), (D.pa + 1 - D.pb) / 2, np.where(D.pa.notna(), D.pa - .01, 1 - D.pb + .01)); D = D[D.p.notna() & (D.p > .04) & (D.p < .96)]
D['d'] = pd.to_datetime(D.ini, unit='s').dt.strftime('%Y-%m-%d'); D['h'] = (D.ini % 86400) // 10800
D['q'] = (D.p - .5).abs(); D = D.sort_values(['ini', 'ev', 'q']).drop_duplicates(['ev', 'T', 'n']); print(len(D), D.groupby('T').agg(n=('id', 'size'), y=('y', 'mean'), p=('p', 'mean')).round(3).to_string())
F = D.to_dict('records'); FAV = ('serie', 'mapa1', 'hándicap mapas', 'hándicap rondas', 'primera sangre')
class Doble(Estudio):   # cada variante de memoria se prueba también en contra (enmienda 1)
    def add(s, fam, var, ap):
        super().add(fam, var, [a[0] for a in ap]); 
        if not fam.startswith('E8'): super().add(fam + ' · CONTRA', var, [a[1] for a in ap])
S = Doble('Esports, memoria', cortes([x['d'] for x in F if x['T'] == 'serie']))
def ap(x, lado, c): return ap_(x, lado, c), ap_(x, 1 - lado, c)
def ap_(x, lado, c):   # lado 0/1
    p = x['pa'] if lado == 0 else x['pb']
    return (x['d'], x['ev'], coste(p), float((x['y'] == 1) == (lado == 0)), c) if p == p and .04 < p < .96 else (x['d'], x['ev'], None, 0, c)
for T in ('serie', 'mapa1', 'total mapas', 'hándicap mapas', 'kills', 'rondas', 'hándicap rondas', 'primera sangre'):
    L = [x for x in F if x['T'] == T]
    for x in L: x['o'] = int(x['p'] < .5) if T in FAV else 0; x['r'] = (x['y'] - x['p']) * (1 if x['o'] == 0 else -1)
    cs = {'E1 torneo': lambda x: x['tor'] and (x['j'], x['tor']), 'E2 juego×formato': lambda x: (x['j'], x['bo'], x['n']), 'E5 hora': lambda x: (x['j'], x['h']), 'E6 línea': (lambda x: (x['j'], x['l'], x['n'])) if T not in ('serie', 'mapa1', 'primera sangre') else (lambda x: (x['j'], x['bo'], int(abs(x['p'] - .5) * 10)))}
    for fam, c in cs.items():
        M = memoria(L, c, lambda x: x['r'])
        for u in (.03, .06): S.add(f'{fam} · {T}', f'memoria ≥{u}', [ap(x, x['o'] if m > 0 else 1 - x['o'], c(x)) for x, m in zip(L, M) if m is not None and abs(m) >= u])
    # equipos: memoria de cada equipo (en totales, los dos suman)
    H = collections.defaultdict(list); Me = []; i = 0
    while i < len(L):
        j = i
        while j < len(L) and L[j]['d'] == L[i]['d']:
            x = L[j]; k = [(x['j'], nn(z)) for z in (x['a'], x['b'])] if T in FAV else [(x['j'], nn(z)) for z in re.split(r' vs\.? ', '')]; x['k'] = k
            m = [sum(H[z]) / (len(H[z]) + 20) if len(H[z]) >= 5 else None for z in k]; Me.append(m[0] - m[1] if len(m) == 2 and None not in m else None); j += 1
        for q in range(i, j):
            x = L[q]
            if len(x['k']) == 2: H[x['k'][0]].append(x['y'] - x['p']); H[x['k'][1]].append(x['p'] - x['y'])
        i = j
    if T in FAV:
        for u in (.03, .06): S.add(f'E3 equipo · {T}', f'dif de memoria ≥{u}', [ap(x, 0 if m > 0 else 1, x['k'][0 if m > 0 else 1]) for x, m in zip(L, Me) if m is not None and abs(m) >= u])
        c = lambda x: (x['j'],) + tuple(sorted(z[1] for z in x['k'])); s = lambda x: 1 if x['k'][0][1] <= x['k'][1][1] else -1; M = memoria(L, c, lambda x: (x['y'] - x['p']) * s(x), k=5, nmin=2)
        S.add(f'E4 pareja · {T}', 'memoria ≥0.06 (n≥2, k 5)', [ap(x, 0 if m * s(x) > 0 else 1, c(x)) for x, m in zip(L, M) if m is not None and abs(m) >= .06])
# equipos en totales: nombres del ganador de serie del mismo partido
NB = {x['ev']: ((x['j'], nn(x['a'])), (x['j'], nn(x['b']))) for x in F if x['T'] == 'serie'}
for T in ('total mapas', 'kills', 'rondas'):
    L = [x for x in F if x['T'] == T and x['ev'] in NB]; H = collections.defaultdict(list); Me = []; i = 0
    while i < len(L):
        j = i
        while j < len(L) and L[j]['d'] == L[i]['d']: m = [sum(H[z]) / (len(H[z]) + 20) if len(H[z]) >= 5 else None for z in NB[L[j]['ev']]]; Me.append(None if None in m else m[0] + m[1]); j += 1
        for q in range(i, j):
            for z in NB[L[q]['ev']]: H[z].append(L[q]['y'] - L[q]['p'])
        i = j
    for u in (.03, .06): S.add(f'E3 equipo · {T}', f'suma de memorias ≥{u}', [ap(x, 0 if m > 0 else 1, NB[x['ev']][0]) for x, m in zip(L, Me) if m is not None and abs(m) >= u])
# E7: mapa 2, 5 minutos después del final del mapa 1; referencia = ganador del mapa 1
P = pd.read_pickle(f'{DAT}/esports.pkl'); P = P[P.m2.notna() & P.f1.notna() & P.g1.notna() & P.y2.isin([0, 1]) & (P.bo >= 3)].copy(); P['ga'] = P.g1.astype(int)   # 1 = ganó a
P['lad'] = np.where(P.ga == 1, P.s2, 1 - P.s2).astype(int); tt = P.f1.values + 300
P['pg'], _ = O.despues(P.m2.values, P.lad.values, tt, tt + 900); P['pq'], _ = O.despues(P.m2.values, 1 - P.lad.values, tt, tt + 900); P['yg'] = np.where(P.ga == 1, P.y2, 1 - P.y2)
P['p'] = np.where(P.pg.notna() & P.pq.notna(), (P.pg + 1 - P.pq) / 2, np.where(P.pg.notna(), P.pg - .01, 1 - P.pq + .01)); P = P[P.p.notna()]; P['d'] = pd.to_datetime(P.ini, unit='s').dt.strftime('%Y-%m-%d'); Q = P.sort_values('ini').to_dict('records')
def ap2(x, gan, c): return ap2_(x, gan, c), ap2_(x, not gan, c)
def ap2_(x, gan, c): p = x['pg'] if gan else x['pq']; return (x['d'], x['ev'], coste(p) if p == p and .04 < p < .96 else None, float((x['yg'] == 1) == gan), c)
for et, c in (('torneo', lambda x: x['tor'] and (x['j'], x['tor'])), ('juego×formato', lambda x: (x['j'], x['bo'])), ('ganador del mapa 1', lambda x: (x['j'], x['na'] if x['ga'] else x['nb'])), ('perdedor del mapa 1', lambda x: (x['j'], x['nb'] if x['ga'] else x['na']))):
    M = memoria(Q, c, lambda x: x['yg'] - x['p'], nmin=5 if 'mapa' in et else 10)
    for u in (.03, .06): S.add('E7 mapa 2 tras mapa 1', f'{et} ≥{u}', [ap2(x, m > 0, c(x)) for x, m in zip(Q, M) if m is not None and abs(m) >= u])
# E8: carga de partidos en 72 h
U = collections.defaultdict(list); C8 = []
for x in [x for x in F if x['T'] == 'serie']:
    n = [sum(x['ini'] - 259200 < z < x['ini'] - 3600 for z in U[k]) for k in x['k']]; U[x['k'][0]].append(x['ini']); U[x['k'][1]].append(x['ini'])
    if min(len(U[k]) for k in x['k']) >= 5 and abs(n[0] - n[1]) >= 2: C8.append((x, 0 if n[0] > n[1] else 1))
for s, n in ((0, 'por el cargado'), (1, 'por el descansado')): S.add('E8 carga 72 h', n, [ap(x, k ^ s, x['j']) for x, k in C8])
S.cerrar()
if len(sys.argv) > 1: pickle.dump((S.V, S.c), open(sys.argv[1], 'wb'))
