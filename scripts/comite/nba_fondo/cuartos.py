"""Bloque R: cuartos y mitades (solo oct-dic 2026). 1Q antes del partido; 2Q, 3Q, 4Q y 2H 60 s después de acabar el período anterior (hora real de ESPN).
Kalshi: ask de la vela de 1 min; Polymarket: primera compra real entre +60 y +300 s. Uso: python3 cuartos.py <dir>"""
import sys
import numpy as np, pandas as pd
from comun import Bloque, fase, ganancia
from cotiza import Kalshi, Poly
from estado import carga
S = sys.argv[1]; km = pd.read_parquet(S + '/km.parquet'); INV = {'GS': 'GSW', 'NY': 'NYK', 'SA': 'SAS', 'NO': 'NOP', 'UTAH': 'UTA', 'WSH': 'WAS'}
TT = {'1QTOTAL': (1, 'T'), '2QTOTAL': (2, 'T'), '3QTOTAL': (3, 'T'), '4QTOTAL': (4, 'T'), '2HTOTAL': (5, 'T'), '1QSPREAD': (1, 'S'), '2QSPREAD': (2, 'S'), '3QSPREAD': (3, 'S'), '4QSPREAD': (4, 'S'), '2HSPREAD': (5, 'S')}
km = km[km.s.isin(TT) & km.id.notna() & km.y.notna()]; km['id'] = km.id.astype(int); km = km[km.g.str[:5].isin(['26OCT', '26NOV', '26DEC'])]
G, P, _ = carga(S, set(km.id)); km = km[km.id.isin(P)]; km['q'], km['tp'] = km.s.map(lambda x: TT[x][0]), km.s.map(lambda x: TT[x][1]); km['eq'] = km.ticker.str.rsplit('-', n=1).str[1].str.extract(r'^([A-Z]+)')[0]
km['ah'] = np.where(km.tp == 'T', -1, (km['eq'] == km.id.map(G.h).map(lambda x: INV.get(x, x))).astype(int)); A = Kalshi(S, km.tid.unique())
T = {}
for g, d in P.items():
    T[(g, 1)] = (int(G.t[g].timestamp()) - 660, 0, 0)
    e = d[d.tipo == 'End Period']
    for q in (2, 3, 4):
        x = e[e.per == q - 1]
        if len(x): T[(g, q)] = (int(x.t.iloc[0]), int(x.sh.iloc[0] - x.sa.iloc[0]), int(x.sh.iloc[0] + x.sa.iloc[0]))
    if (g, 3) in T: T[(g, 5)] = T[(g, 3)]
X = km[['id', 'q', 'tp', 'ah', 'tid', 'y']].copy(); X['casa'] = 'k'; c = [A.cot(t, T[(i, q)][0] + 60) if (i, q) in T else (np.nan, np.nan) for t, i, q in zip(X.tid, X.id, X.q)]; X['pa'], X['pb'] = [v[1] for v in c], [1 - v[0] for v in c]; X = X[X.pa + X.pb <= 1.10]; X['ga'] = X.y
pk = pd.read_parquet(S + '/pmk.parquet'); pk = pk[pk.mt.str.match(r'q[1-4]_(totals|spreads)') & pk.gid.isin(P) & (pk.fecha >= '2026-10-01')]; PP = Poly(S, pk.id.unique()); Y = pd.DataFrame(dict(id=pk.gid, q=pk.mt.str[1].astype(int), tp=np.where(pk.mt.str.contains('total'), 'T', 'S'), ah=np.where(pk.mt.str.contains('total'), -1, pk.ah), casa='p', ga=pk.ra))
for l, n in ((0, 'pa'), (1, 'pb')): Y[n] = [PP.compra(m, l, T[(i, q)][0] + 60, T[(i, q)][0] + 300) if (i, q) in T else np.nan for m, i, q in zip(pk.id, pk.gid, Y.q)]
X = pd.concat([X, Y]); X['med'] = np.where(X.pa.notna() & X.pb.notna(), (X.pa + 1 - X.pb) / 2, X.pa.fillna(1 - X.pb)); X = X[(X.med - .5).abs() <= .15]
X['fecha'] = X.id.map(G.fecha); X['et'] = fase(X.fecha, 'cuartos'); X['m'] = [T[(i, q)][1] for i, q in zip(X.id, X.q)]; X['pt'] = [T[(i, q)][2] for i, q in zip(X.id, X.q)]; X['sp'], X['to'] = X.id.map(G.sp_c), X.id.map(G.to_c)
for l, s in (('a', 1), ('b', 0)): X['y' + l] = [ganancia(p, g if s else 1 - g, k) if p == p else np.nan for p, g, k in zip(X['p' + l], X.ga, X.casa)]
X = X.assign(d=(X.med - .5).abs()).sort_values('d').drop_duplicates(['casa', 'id', 'q', 'tp']); print(X.groupby(['casa', 'tp', 'q']).size().unstack())
B = Bloque('R · cuartos y mitades (oct-dic 2026)', 25); CN = dict(k='Kalshi', p='Polymarket'); QN = {1: '1Q', 2: '2Q', 3: '3Q', 4: '4Q', 5: '2.ª parte'}
for ca in 'kp':
    for q in (1, 2, 3, 4, 5):
        d = X[(X.casa == ca) & (X.q == q) & (X.tp == 'T')]; F = f'{CN[ca]} total'; esp = d.to * ({1: 0, 2: .25, 3: .5, 4: .75, 5: .5}[q]); R = [('todos', d.q > 0)]
        if q > 1: R += [('ritmo ≥8 sobre lo esperado', d.pt - esp >= 8), ('ritmo ≥8 bajo lo esperado', d.pt - esp <= -8), ('ventaja ≥15', d.m.abs() >= 15), ('ventaja ≤5', d.m.abs() <= 5)]
        else: R += [('total ≥240', d.to >= 240), ('hándicap ≥8', d.sp.abs() >= 8)]
        for n, s in R:
            for l, x in (('a', 'Más'), ('b', 'Menos')): B.var(F, f'{QN[q]} {n} → {x}', d[s]['y' + l], d[s].id, d[s].et)
        d = X[(X.casa == ca) & (X.q == q) & (X.tp == 'S') & (X.ah >= 0)].copy(); d['yl'], d['yv'] = np.where(d.ah == 1, d.ya, d.yb), np.where(d.ah == 1, d.yb, d.ya); fl = d.sp < 0; F = f'{CN[ca]} hándicap'
        d['yf'], d['yd'] = np.where(fl, d.yl, d.yv), np.where(fl, d.yv, d.yl); d['yg'], d['yp'] = np.where(d.m > 0, d.yl, d.yv), np.where(d.m > 0, d.yv, d.yl)
        for c, x in (('yf', 'favorito'), ('yd', 'no favorito'), ('yl', 'local'), ('yv', 'visitante')): B.var(F, f'{QN[q]} todos → {x}', d[c], d.id, d.et)
        if q > 1:
            for u in (8, 15):
                for c, x in (('yg', 'el que gana'), ('yp', 'el que pierde')): s = d.m.abs() >= u; B.var(F, f'{QN[q]} ventaja ≥{u} → {x}', d[s][c], d[s].id, d[s].et)
B.resumen()
