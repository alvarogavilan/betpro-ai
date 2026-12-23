"""Bloque Q: 1.ª parte, 1.er cuarto y total por equipo ANTES del partido, y coherencia con el total/hándicap del partido. python3 partes.py <dir>"""
import sys
import numpy as np, pandas as pd
from comun import Bloque, fase, ganancia
from cotiza import Kalshi, Poly
S = sys.argv[1]; G = pd.read_parquet(S + '/g.parquet'); G = G[G.tipo.isin([2, 3, 5])].drop_duplicates('id'); b = pd.read_parquet(S + '/base/base.parquet'); b['id'] = b.id.astype(int)
G = G.merge(b.drop_duplicates('id')[['id', 'sp_c', 'to_c']], on='id', how='left').set_index('id'); G['T'] = G.t.astype('datetime64[ns, UTC]').astype('int64') // 10**9
km = pd.read_parquet(S + '/km.parquet'); km = km[km.s.isin(['TEAMTOTAL', '1HTOTAL', '1HSPREAD', 'TOTAL', 'SPREAD', '1HWINNER']) & km.id.notna()]; km['id'] = km.id.astype(int)
INV = {'GS': 'GSW', 'NY': 'NYK', 'SA': 'SAS', 'NO': 'NOP', 'UTAH': 'UTA', 'WSH': 'WAS'}; suf = km.ticker.str.rsplit('-', n=1).str[1]; km['eq'] = suf.str.extract(r'^([A-Z]+)')[0]; hh = km.id.map(G.h).map(lambda x: INV.get(x, x)); km['ah'] = np.where(km['eq'].isna() | (km.s == 'TOTAL') | (km.s == '1HTOTAL'), -1, (km['eq'] == hh).astype(int))
A = Kalshi(S, km.tid.unique()); q = np.array([A.cot(t, G['T'][i] - 600) for t, i in zip(km.tid, km.id)]); km['pa'], km['pb'] = q[:, 1], 1 - q[:, 0]; km = km[(km.pa + km.pb - 1 <= .10) & km.y.notna()]; km['ga'], km['gb'] = km.y, 1 - km.y; km['lin'] = km.floor_strike.astype(float); km['casa'] = 'k'
km['tp'] = km.s.map({'TEAMTOTAL': 'equipo', '1HTOTAL': '1H total', '1HSPREAD': '1H hándicap', '1HWINNER': '1H ganador', 'TOTAL': 'total', 'SPREAD': 'hándicap'})
pk = pd.read_parquet(S + '/pmk.parquet'); MT = {'team_totals': 'equipo', 'first_half_totals': '1H total', 'first_half_spreads': '1H hándicap', 'first_half_moneyline': '1H ganador', 'q1_totals': '1Q total', 'totals': 'total', 'spreads': 'hándicap'}; pk = pk[pk.mt.isin(MT)]; PP = Poly(S, pk.id.unique())
pk['T_'] = pk.gid.map(G['T']); pk = pk[pk.T_.notna()]; pk['pa'] = [PP.compra(m, 0, t - 2700, t + 300) for m, t in zip(pk.id, pk.T_)]; pk['pb'] = [PP.compra(m, 1, t - 2700, t + 300) for m, t in zip(pk.id, pk.T_)]
pk['tp'] = pk.mt.map(MT); pk['ga'], pk['gb'], pk['lin'], pk['id'], pk['casa'] = pk.ra, pk.rb, pk.l.astype(float), pk.gid, 'p'
from collections import OrderedDict
NOM = dict(ATL='Hawks', BOS='Celtics', BKN='Nets', CHA='Hornets', CHI='Bulls', CLE='Cavaliers', DAL='Mavericks', DEN='Nuggets', DET='Pistons', GS='Warriors', HOU='Rockets', IND='Pacers', LAC='Clippers', LAL='Lakers', MEM='Grizzlies', MIA='Heat', MIL='Bucks', MIN='Timberwolves', NO='Pelicans', NY='Knicks', OKC='Thunder', ORL='Magic', PHI='76ers', PHX='Suns', POR='Trail Blazers', SAC='Kings', SA='Spurs', TOR='Raptors', UTAH='Jazz', WSH='Wizards')
t = pk.tp == 'equipo'; pk.loc[t, 'ah'] = [1 if NOM[h] in q else 0 if NOM[a] in q else -1 for q, h, a in zip(pk.q[t], pk.eh[t], pk.ea[t])]
c = ['id', 'tp', 'ah', 'lin', 'pa', 'pb', 'ga', 'gb', 'casa']; X = pd.concat([km[c], pk[c]]).join(G[['fecha', 'sp_c', 'to_c', 'T']], on='id'); X['et'] = fase(X.fecha, 'mercado')
# hándicap Kalshi «gana por más de L» → línea −L para ese equipo; en Polymarket l ya lleva signo para el lado a
k = (X.casa == 'k') & X.tp.isin(['hándicap', '1H hándicap']); X.loc[k, 'lin'] = -X.lin[k]
X['med'] = np.where(X.pa.notna() & X.pb.notna(), (X.pa + 1 - X.pb) / 2, X.pa.fillna(1 - X.pb)); X = X[X.med.notna()]
for l in 'ab': X['y' + l] = [ganancia(p, g, k_) if .05 <= p <= .95 else np.nan for p, g, k_ in zip(X['p' + l], X['g' + l], X.casa)]
print(X.groupby(['casa', 'tp', 'et']).id.nunique().unstack(fill_value=0)); X.to_parquet(S + '/xq.parquet')
P = X.assign(d=(X.med - .5).abs()).sort_values('d').drop_duplicates(['casa', 'id', 'tp', 'ah']); P = P[P.d <= .15]; B = Bloque('Q · partes y total por equipo'); CN = dict(k='Kalshi', p='Polymarket')
X['spa'] = np.where(X.ah == 1, X.sp_c, -X.sp_c); P['spa'] = np.where(P.ah == 1, P.sp_c, -P.sp_c); P['eqt'] = (P.to_c - P.spa) / 2
def dos(f, n, d, a='Más', b_='Menos'):
    for l, x in (('a', a), ('b', b_)): B.var(f, f'{n} → {x}', d['y' + l], d.id, d.et)
for ca in 'kp':
    D = P[P.casa == ca]; e = D[D.tp == 'equipo']; F = f'Q1 total por equipo ({CN[ca]})'
    dos(F, 'todos', e); dos(F, 'equipo local', e[e.ah == 1]); dos(F, 'visitante', e[e.ah == 0]); dos(F, 'favorito ≥7', e[e.spa <= -7]); dos(F, 'no favorito ≥7', e[e.spa >= 7]); dos(F, 'total del partido ≥240', e[e.to_c >= 240]); dos(F, 'total ≤222', e[e.to_c <= 222])
    for u in (1, 2): dos(F, f'línea ≥{u} por debajo de (total∓hándicap)/2', e[e.eqt - e.lin >= u]); dos(F, f'línea ≥{u} por encima', e[e.lin - e.eqt >= u])
    for tp, r in (('1H total', .5), ('1Q total', .25)):
        h = D[D.tp == tp]; F = f'Q2 {tp} ({CN[ca]})'; q_ = h.lin / h.to_c
        dos(F, 'todos', h); dos(F, 'hándicap ≥8', h[h.sp_c.abs() >= 8]); dos(F, 'hándicap ≤3', h[h.sp_c.abs() <= 3]); dos(F, 'total ≥240', h[h.to_c >= 240]); dos(F, 'total ≤222', h[h.to_c <= 222])
        dos(F, f'línea/total ≤ {r * 1.0:.3f}', h[q_ <= r * 1.0]); dos(F, f'línea/total ≥ {r * 1.025:.3f}', h[q_ >= r * 1.025])
    h = D[D.tp.isin(['1H hándicap', '1H ganador'])].copy(); fav = h.spa < 0; h['yf'] = np.where(fav, h.ya, h.yb); h['yd'] = np.where(fav, h.yb, h.ya); h['yl'] = np.where(h.ah == 1, h.ya, h.yb); h['yv'] = np.where(h.ah == 1, h.yb, h.ya)
    for tp in ('1H hándicap', '1H ganador'):
        for sn, s in (('todos', h.id > 0), ('hándicap ≥8', h.sp_c.abs() >= 8), ('hándicap ≤4', h.sp_c.abs() <= 4)):
            d = h[(h.tp == tp) & s & (h.ah >= 0)].sort_values('d').drop_duplicates('id')
            for v, n in (('yf', 'favorito'), ('yd', 'no favorito'), ('yl', 'local'), ('yv', 'visitante')): B.var(f'Q3 {tp} ({CN[ca]})', f'{sn} → {n}', d[v], d.id, d.et)
    # bandas de precio en líneas alternativas del partido y de la 1.ª parte
    for tp in ('total', 'hándicap', 'equipo', '1H total', '1H hándicap'):
        d = X[(X.casa == ca) & (X.tp == tp)]
        for l, n in (('a', 'Más' if 'h' != tp[0] and 'dicap' not in tp else 'equipo a'), ('b', 'Menos' if 'dicap' not in tp else 'contra a')):
            for lo, hi in ((.05, .2), (.2, .35), (.65, .8), (.8, .95)): B.var(f'Q4 líneas alternativas ({CN[ca]})', f'{tp}, precio {lo}-{hi} → {n}', d['y' + l].where((d['p' + l] >= lo) & (d['p' + l] < hi)), d.id, d.et)
B.resumen()
