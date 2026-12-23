"""Polymarket NBA: mercado ↔ partido ESPN (slug nba-visitante-local-fecha) y compras de TOMADOR normalizadas (vender B a q = comprar A a 1−q).
Uso: python3 poly_prep.py <dir>  → pmk.parquet (mercados) y pmb.parquet (mid, id, t, l, p, s) ordenado por mid,l,t."""
import sys
import duckdb, numpy as np, pandas as pd
S = sys.argv[1]; m = pd.read_parquet(S + '/pm_m.parquet')
x = m.slug.str.extract(r'^nba-([a-z]{3})-([a-z]{3})-(\d{4}-\d\d-\d\d)')
AB = {'gsw': 'GS', 'nyk': 'NY', 'sas': 'SA', 'nop': 'NO', 'uta': 'UTAH', 'was': 'WSH'}
f = lambda c: c.map(lambda v: AB.get(v, v.upper()) if isinstance(v, str) else None)
m['k'] = f(x[0]) + f(x[1]) + x[2]
G = pd.read_parquet(S + '/g.parquet'); G = G[G.tipo.isin([2, 3, 5])]; G['k'] = G.a + G.h + G.fecha; G = G.drop_duplicates('k')
m = m.merge(G[['k', 'id', 'h', 'a', 'ph', 'pa', 'fecha', 'tipo']].rename(columns={'id': 'gid', 'h': 'eh', 'a': 'ea'}), on='k')
NOM = dict(ATL='Hawks', BOS='Celtics', BKN='Nets', CHA='Hornets', CHI='Bulls', CLE='Cavaliers', DAL='Mavericks', DEN='Nuggets', DET='Pistons', GS='Warriors', HOU='Rockets', IND='Pacers', LAC='Clippers', LAL='Lakers', MEM='Grizzlies', MIA='Heat', MIL='Bucks', MIN='Timberwolves', NO='Pelicans', NY='Knicks', OKC='Thunder', ORL='Magic', PHI='76ers', PHX='Suns', POR='Trail Blazers', SAC='Kings', SA='Spurs', TOR='Raptors', UTAH='Jazz', WSH='Wizards')
ql = pd.to_numeric(m.q.fillna('').str.extract(r'\(([+-]\d+\.?\d*)\)')[0]); m['l'] = np.where(m.mt.str.contains('spreads') & ql.notna(), ql, m.l)   # el signo bueno es el del título
# lado 0 (a): ¿es el local?
m['ah'] = [1 if a and NOM[h] in a else 0 if a and NOM[v] in a else -1 for a, h, v in zip(m.a.fillna(''), m.eh, m.ea)]
print('partidos con mercado', m.gid.nunique(), m.groupby('mt').ah.value_counts().unstack().loc[['moneyline', 'spreads', 'totals', 'first_half_spreads']])
ml = m[(m.mt == 'moneyline') & (m.ah >= 0)]; g = np.where(ml.ph > ml.pa, 1, 0); print('ML coincide con ESPN', ((ml.ra == 1) == (ml.ah == g)).mean(), 'por partido', ml.groupby('gid').size().value_counts().to_dict())
sp = m[(m.mt == 'spreads') & (m.ah >= 0) & m.l.notna()]; mar = np.where(sp.ah == 1, sp.ph - sp.pa, sp.pa - sp.ph); print('hándicap coincide (a cubre l)', ((sp.ra == 1) == (mar + sp.l > 0)).mean())
to = m[(m.mt == 'totals') & m.l.notna()]; print('total coincide', ((to.ra == 1) == (to.ph + to.pa > to.l)).mean(), to.a.value_counts().head(3).to_dict())
m.drop(columns=['k']).to_parquet(S + '/pmk.parquet')
c = duckdb.connect(); c.execute("set memory_limit='9GB'; set threads=4"); t = c.execute(f"select typeof(m), typeof(rol), typeof(op), typeof(lado) from '{S}/pm_t.parquet' limit 1").fetchone(); print(t)
c.fetchall() if 0 else None; c.close(); c = duckdb.connect(); c.execute("set memory_limit='9GB'"); c.register('mk', m[['id', 'gid']].astype({'id': 'int64', 'gid': 'int64'}))
c.execute(f"""copy (select cast(x.m as int) mid, mk.gid gid, x.t t, cast(case when x.op='B' then x.lado else 1-x.lado end as tinyint) l,
 cast(case when x.op='B' then x.p else 1-x.p end as float) p, cast(x.s as float) s from '{S}/pm_t.parquet' x join mk on mk.id=cast(x.m as bigint) where x.rol='T' order by 1,4,3) to '{S}/pmb.parquet' (format parquet)""")
print(c.execute(f"select count(*), count(distinct mid) from '{S}/pmb.parquet'").fetchone())
