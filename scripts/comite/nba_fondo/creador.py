"""Bloque M: orden límite contra el flujo de tomadores en Polymarket NBA. Uso: python3 creador.py <dir>
Instantes fijos: previo T−6 h, T−2 h, T−30 min (ventana hasta el siguiente); directo salto+15, +45, +75, +105 min (30 min). En cada mercado, instante y lado:
la primera compra real de ≥10 participaciones a p; nuestra orden (1 céntimo mejor) se habría llevado esa compra: compramos lo contrario a 1−p+0,01."""
import sys
import duckdb, numpy as np, pandas as pd
from comun import Bloque, fase
S = sys.argv[1]; G = pd.read_parquet(S + '/g.parquet').drop_duplicates('id').set_index('id'); K = pd.read_parquet(S + '/pmk.parquet')
TP = {'points': 'puntos', 'rebounds': 'rebotes', 'assists': 'asistencias', 'threes': 'triples', 'steals': 'robos', 'blocks': 'tapones', 'moneyline': 'ganador', 'spreads': 'hándicap', 'totals': 'total', 'first_half_spreads': '1H hándicap', 'first_half_totals': '1H total', 'first_half_moneyline': '1H ganador', 'team_totals': 'equipo'}
K = K[K.mt.isin(TP)]; K['T'] = (K.gid.map(G.t).astype('datetime64[ns, UTC]').astype('int64') // 10**9); c = duckdb.connect(); c.execute("set memory_limit='8GB'"); c.register('k', K[['id', 'gid', 'T']].astype('int64'))
V = [(-21600, -7200, 'previo'), (-7200, -1800, 'previo'), (-1800, 0, 'previo')] + [(600 + m * 60, 600 + m * 60 + 1800, 'directo') for m in (15, 45, 75, 105)]; R = []
for i, (a, b, f) in enumerate(V):
    d = c.execute(f"select t.mid, k.gid, t.l, arg_min(t.p, t.t) p from '{S}/pmb.parquet' t join k on k.id=t.mid where t.t>=k.T+({a}) and t.t<k.T+({b}) and t.s>=10 group by 1,2,3").df(); d['f'] = f; d['i'] = i; R.append(d)
R = pd.concat(R).merge(K[['id', 'mt', 'ra', 'rb', 'fecha', 'a']], left_on='mid', right_on='id'); R['tp'] = R.mt.map(TP); g = np.where(R.l == 0, R.rb, R.ra); q = 1 - R.p + .01
R['y'] = np.where((R.p >= .05) & (R.p <= .95), g / q - 1, np.nan); R['et'] = fase(R.fecha, 'mercado'); print(R.groupby(['tp', 'et']).size().unstack(fill_value=0))
B = Bloque('M · creador del precio (Polymarket)'); ou = ~R.tp.isin(['ganador', 'hándicap', '1H hándicap', '1H ganador'])
R['band'] = pd.cut(R.p, [0, .2, .4, .6, .8, 1], labels=['<0,20', '0,20-0,40', '0,40-0,60', '0,60-0,80', '>0,80'])
for (tp, f), d in R.groupby(['tp', 'f']):
    o = ou[d.index].iloc[0] if False else tp not in ('ganador', 'hándicap', '1H hándicap', '1H ganador')
    for l in ((0, 1) if o else (None,)):
        e = d if l is None else d[d.l == l]; n = {None: 'compran', 0: 'compran Más', 1: 'compran Menos'}[l]
        B.var(f'M {f}', f'{tp} {f}: {n}, todos los precios', e.y, e.gid, e.et)
        for b, x in e.groupby('band', observed=True): B.var(f'M {f}', f'{tp} {f}: {n} a {b}', x.y, x.gid, x.et)
B.resumen()
