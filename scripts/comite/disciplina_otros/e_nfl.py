"""E. NFL: arbitro principal por TIPO de falta → total (cuota real nflverse). Uso: python3 e_nfl.py"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ev import *
N = '/home/user/ag_datos/ola2_disciplina_otros/nflv/'
DEF = ['Defensive Pass Interference', 'Defensive Holding', 'Illegal Contact']
OFS = ['Offensive Holding']
R = []
for y in range(2006, 2027):
    p = pd.read_parquet(N + f'p{y}.parquet', columns=['game_id', 'penalty_type', 'penalty_yards', 'posteam', 'penalty_team']); p = p[p.penalty_type.notna()]
    y_ = p.penalty_yards.fillna(0); dd = p.penalty_team != p.posteam
    R.append(pd.DataFrame(dict(game_id=p.game_id, d=y_ * p.penalty_type.isin(DEF), nd=p.penalty_type.isin(DEF) * 1, o=p.penalty_type.isin(OFS) * 1, sal=y_ * np.where(dd, 1, -1))).groupby('game_id').sum())
R = pd.concat(R); g = pd.read_csv(N + 'games.csv', low_memory=False); g = g[g.season >= 2006].merge(R, left_on='game_id', right_index=True, how='left')
g = g[g.total.notna()].sort_values(['gameday', 'gametime']).reset_index(drop=True)
o = pd.read_csv(N + 'off.csv'); o = o[o.position.str.lower().eq('referee')].drop_duplicates('game_id').set_index('game_id').official_name
g['ref'] = g.referee.fillna(g.game_id.map(o)); print('partidos', len(g), 'sin arbitro', g.ref.isna().groupby(g.season).sum().to_dict())
for c in ('d', 'o', 'sal'):
    med = g[c].shift(1).rolling(500, min_periods=100).mean(); g['x' + c] = g[c] - med
    gr = g.groupby('ref')['x' + c]; n = gr.cumcount(); s = gr.transform(lambda s: s.shift(1).cumsum()); s = s.fillna(0); g['t' + c] = np.where(n >= 15, s / (n + 15), np.nan)
    g['p' + c] = g['t' + c].rolling(600, min_periods=100).rank(pct=True)
    ok = g['t' + c].notna() & g['x' + c].notna(); print(f'{c}: la media previa predice la de hoy r={np.corrcoef(g["t"+c][ok], g["x"+c][ok])[0,1]:+.3f}; con puntos − línea r={np.corrcoef(g["t"+c][ok], (g.total-g.total_line)[ok])[0,1]:+.3f} (n {ok.sum()})')
print('falta de HOY con puntos − línea (sin poder saberlo antes):', {c: round(np.corrcoef(g[c].fillna(0), g.total - g.total_line.fillna(g.total))[0, 1], 3) for c in ('d', 'nd', 'o', 'sal')})
am = lambda q: np.where(q.abs() >= 100, np.where(q > 0, 1 + q / 100, 1 + 100 / q.abs()), 1.909)
g['qo'], g['qu'] = am(g.over_odds), am(g.under_odds); C = [('2008-07-01', '2015-07-01'), ('2015-07-01', '2021-07-01'), ('2021-07-01', '2027-07-01')]
for nom, m, mas in (('E1 interferencias alto → Más', g.pd > .8, 1), ('E1 interferencias bajo → Menos', g['pd'] < .2, 0), ('E2 sujeción ofensiva alto → Menos', g.po > .8, 0), ('E2 sujeción ofensiva bajo → Más', g.po < .2, 1), ('E3 saldo alto → Más', g.psal > .8, 1), ('E3 saldo bajo → Menos', g.psal < .2, 0)):
    x = g[m & g.total_line.notna()]; fase(nom, gan(ou(x.total, x.total_line, bool(mas)), x.qo if mas else x.qu), x.gameday, C)
