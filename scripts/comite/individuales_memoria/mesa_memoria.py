"""Tenis de mesa: memoria por jugador, pareja, hora local y día de la semana contra el precio. Kalshi (TT Elite y Star), Smarkets (TT Elite, Czech Liga Pro) y Setka (Polymarket).
Uso: MESA_DATOS=<dir> python3 -I mesa_memoria.py [salida.pkl]"""
import sys, os, pickle, collections
AQ = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [AQ, os.path.join(AQ, '..', 'mesa_esports')]
import numpy as np, pandas as pd
from comun import Ops, DAT
from protocolo import coste, CORTE
import mesa_kalshi, smk_mesa
from base import *
K_ = pd.concat([mesa_kalshi.cargar(s).assign(lig=s) for s in ('KXTTELITEMATCH', 'KXTTSTARMATCH')]); ck = mesa_kalshi.ck
K_['ca'], K_['cb'] = [np.where((K_[c] > .04) & (K_[c] < .96), ck(K_[c]), np.nan) for c in ('pa', 'pb')]
K_['p'] = np.where(K_.ja.notna() & K_.jb.notna(), (K_.ja + 1 - K_.jb) / 2, np.where(K_.ja.notna(), K_.ja, 1 - K_.jb))
M_ = smk_mesa.cargar(f'{DAT}/reg'); M_ = M_[M_.ini < 1797984000]; net = lambda q: 1 / (1 + .98 * (q - 1)); M_['ca'], M_['cb'] = net(M_.qa), net(M_.qb); M_['p'] = (1 / M_.qa) / (1 / M_.qa + 1 / M_.qb)
Z = pd.read_pickle(f'{DAT}/setka.pkl'); Z = Z[(Z.ini < CORTE) & Z.y.isin([0, 1])].copy(); O = Ops(); t = Z.ini.values - 60
pa, _ = O.antes(Z.ml.values, 0, t, t - 21600); pb, _ = O.antes(Z.ml.values, 1, t, t - 21600); Z['ca'], Z['cb'] = [np.where((p > .04) & (p < .96), coste(p), np.nan) for p in (pa, pb)]; Z['p'] = np.where(np.isfinite(pa) & np.isfinite(pb), (pa + 1 - pb) / 2, np.where(np.isfinite(pa), pa - .01, 1 - pb + .01))
V = []
for nom, D in (('Kalshi', K_), ('Smarkets', M_), ('Setka', Z)):
    D = D[np.isfinite(D.p) & D.y.isin([0, 1])].sort_values(['ini', 'ev']).copy(); D['d'] = pd.to_datetime(D.ini + 3600, unit='s').dt.strftime('%Y-%m-%d'); D['h'] = ((D.ini + 3600) % 86400) // 10800; D['w'] = pd.to_datetime(D.ini + 3600, unit='s').dt.dayofweek
    L = D[['ev', 'lig', 'd', 'h', 'w', 'a', 'b', 'y', 'p', 'ca', 'cb']].to_dict('records'); S = Estudio(f'Tenis de mesa · {nom}', cortes([x['d'] for x in L])); print(nom, len(L), 'jugadores', len({x[k] for x in L for k in 'ab'}))
    ap = lambda x, lado, c: (x['d'], x['ev'], x['ca'] if lado == 0 else x['cb'], float((x['y'] == 1) == (lado == 0)), c)
    ap2 = lambda x, l, c: (lambda a: a if a[2] == a[2] else a[:2] + (None,) + a[3:])(ap(x, l, c))
    H = collections.defaultdict(list); Me = []; i = 0
    while i < len(L):
        j = i
        while j < len(L) and L[j]['d'] == L[i]['d']: m = [sum(H[z]) / (len(H[z]) + 20) if len(H[z]) >= 5 else None for z in (L[j]['a'], L[j]['b'])]; Me.append(None if None in m else m[0] - m[1]); j += 1
        for q in range(i, j): x = L[q]; H[x['a']].append(x['y'] - x['p']); H[x['b']].append(x['p'] - x['y'])
        i = j
    for u in (.03, .06, .12): S.add('T1 jugador', f'dif de memoria ≥{u}', [ap2(x, 0 if m > 0 else 1, x['a'] if m > 0 else x['b']) for x, m in zip(L, Me) if m is not None and abs(m) >= u])
    for u in (.03, .06, .12): S.add('T1b contra la memoria del jugador', f'dif de memoria ≥{u}', [ap2(x, 1 if m > 0 else 0, x['a'] if m > 0 else x['b']) for x, m in zip(L, Me) if m is not None and abs(m) >= u])
    c = lambda x: tuple(sorted((x['a'], x['b']))); s = lambda x: 1 if x['a'] <= x['b'] else -1; M = memoria(L, c, lambda x: (x['y'] - x['p']) * s(x), k=5, nmin=2)
    for u in (.06, .12): S.add('T2 pareja', f'memoria ≥{u} (n≥2, k 5)', [ap2(x, 0 if m * s(x) > 0 else 1, c(x)) for x, m in zip(L, M) if m is not None and abs(m) >= u])
    for u in (.06, .12): S.add('T2b contra la memoria de la pareja', f'memoria ≥{u} (n≥2, k 5)', [ap2(x, 1 if m * s(x) > 0 else 0, c(x)) for x, m in zip(L, M) if m is not None and abs(m) >= u])
    f = lambda x: int(x['p'] < .5); r = lambda x: (x['y'] - x['p']) * (1 if f(x) == 0 else -1)
    for fam, c in (('T3 favorito · hora local', lambda x: (x['lig'], x['h'])), ('T4 favorito · día de la semana', lambda x: (x['lig'], x['w']))):
        M = memoria(L, c, r)
        for u in (.015, .03):
            S.add(fam, f'memoria ≥{u}', [ap2(x, f(x) if m > 0 else 1 - f(x), c(x)) for x, m in zip(L, M) if m is not None and abs(m) >= u])
            S.add(fam + ' · contra', f'contra la memoria ≥{u}', [ap2(x, 1 - f(x) if m > 0 else f(x), c(x)) for x, m in zip(L, M) if m is not None and abs(m) >= u])
    S.cerrar(); V.append((nom, S.V, S.c))
if len(sys.argv) > 1: pickle.dump(V, open(sys.argv[1], 'wb'))
