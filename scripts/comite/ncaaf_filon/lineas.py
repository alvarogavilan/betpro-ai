"""Línea de total y de hándicap del local por partido, a partir de cfb_line_odds.csv.gz (cfbfastR-data).
Uso: lineas.py <cfb_line_odds.csv.gz> <salida.pkl>"""
import sys, numpy as np, pandas as pd
d = pd.read_csv(sys.argv[1], low_memory=False); d = d[d.game_id.notna()]; d['gid'] = d.game_id.astype('int64'); d['lines'] = pd.to_numeric(d.lines, errors='coerce'); d['odds'] = pd.to_numeric(d.odds, errors='coerce')
t = d[(d.market_type == 'total') & d.lines.between(25, 95)]
o = t[t.abbr.str.lower() == 'over'].groupby(['gid', 'book']).agg(l=('lines', 'last'), qo=('odds', 'last')); u = t[t.abbr.str.lower() == 'under'].groupby(['gid', 'book']).agg(lu=('lines', 'last'), qu=('odds', 'last'))
T = o.join(u, how='outer').reset_index(); T['l'] = T.l.fillna(T.lu)
dec = lambda a: np.where(a > 0, 1 + a / 100, 1 + 100 / a.abs())
for c in ('qo', 'qu'): T[c] = np.where(T[c].abs() >= 100, dec(T[c].replace(0, np.nan)), np.nan)
G = T.groupby('gid').agg(tot=('l', 'median'), tmin=('l', 'min'), tmax=('l', 'max'), nb=('l', 'size'))
CASAS = ['bet365', 'DraftKings', 'ESPN Bet', 'Bovada', 'BOVADA & bodog', 'PINNACLE', '5Dimes & sportbet', 'William Hill (New Jersey)', 'consensus']   # una casa concreta, por orden fijo
T['ord'] = T.book.map({b: i for i, b in enumerate(CASAS)}); C = T[T.ord.notna()].sort_values('ord').groupby('gid').first()[['book', 'l', 'qo', 'qu']]; G = G.join(C.rename(columns={'l': 'lc'}))
# hándicap: cada abreviatura se asigna al equipo con el que más veces aparece (sin parecidos de nombres)
s = d[(d.market_type == 'spread') & d.lines.between(-70, 70) & d.home_team_id.notna() & d.away_team_id.notna()].copy(); s['abbr'] = s.abbr.astype(str).str.upper()
u1 = s.drop_duplicates(['gid', 'abbr']); L = pd.concat([u1[['abbr', 'home_team_id']].set_axis(['abbr', 'id'], axis=1), u1[['abbr', 'away_team_id']].set_axis(['abbr', 'id'], axis=1)])
cn = L.groupby(['abbr', 'id']).size().rename('n').reset_index(); tot = u1.groupby('abbr').size(); cn['p'] = cn.n / cn.abbr.map(tot)
mp = cn[(cn.p >= .3)].groupby('abbr').id.agg(set)
def lado(a, h, v):
    x = mp.get(a, set()); return 1 if h in x and v not in x else -1 if v in x and h not in x else 0
u1['lado'] = [lado(a, h, v) for a, h, v in zip(u1.abbr, u1.home_team_id, u1.away_team_id)]
s = s.merge(u1[['gid', 'abbr', 'lado']], on=['gid', 'abbr']); s = s[s.lado != 0]; s['hl'] = s.lines * s.lado
H = s.groupby(['gid', 'book']).hl.last().reset_index(); H['hl'] = H.hl.where(H.hl.notna()); H = H.groupby('gid').hl.agg(hl='median', hmin='min', hmax='max', hn='size'); G = G.join(H, how='outer')
print('sin lado', (u1.lado == 0).mean().round(3), 'partidos', len(G), 'con total', G.tot.notna().sum(), 'con hándicap', G.hl.notna().sum(), 'línea ambigua (casas en lados opuestos >7)', ((G.hmax - G.hmin) > 14).sum())
G.to_pickle(sys.argv[2])
