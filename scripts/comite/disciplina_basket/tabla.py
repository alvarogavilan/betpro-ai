"""Tabla jugador-partido con historia SOLO anterior, riesgo de faltas, trío y línea del partido.
Uso: tabla.py <nba|wnba|mens-college-basketball> <dir_box> <base_partidos.parquet|-> <salida.parquet> [desde_temporada]"""
import sys, glob, os, numpy as np, pandas as pd
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'nba_estructural'))
from arbitros import tendencias, percentil_previo
L, DB, BASE, OUT = sys.argv[1:5]; Y0 = int(sys.argv[5]) if len(sys.argv) > 5 else 2011
C = 'game_id season season_type game_date athlete_id athlete_display_name team_id opponent_team_id home_away starter did_not_play reason ejected athlete_position_abbreviation minutes points rebounds assists three_point_field_goals_made field_goals_attempted free_throws_attempted free_throws_made steals blocks turnovers fouls'.split()
R = []
for f in sorted(glob.glob(DB + '/player_box_*.parquet')):
    if int(f[-12:-8]) < Y0: continue
    d = pd.read_parquet(f); R.append(d[[c for c in C if c in d]])
J = pd.concat(R, ignore_index=True)
J.columns = [dict(game_id='id', season='ses', season_type='tipo', game_date='f', athlete_id='j', athlete_display_name='n', team_id='eq', opponent_team_id='riv', home_away='loc', starter='tit', did_not_play='dnp', reason='r', athlete_position_abbreviation='pos',
                  minutes='min', points='pts', rebounds='reb', assists='ast', three_point_field_goals_made='tpm', field_goals_attempted='fga', free_throws_attempted='fta', free_throws_made='ftm', steals='stl', blocks='blk', turnovers='tov', fouls='pf').get(c, c) for c in J.columns]
if len(sys.argv) > 6:                                   # partidos más recientes, de nba_fondo (g.parquet y j.parquet)
    G2 = pd.read_parquet(sys.argv[6] + '/g.parquet'); G2 = G2[~G2.id.isin(J.id) & G2.tipo.isin([2, 3, 5]) & (G2.ses == G2.ses.max())]; j2 = pd.read_parquet(sys.argv[6] + '/j.parquet').merge(G2[['id', 'fecha', 'ses', 'tipo', 'hid', 'aid']], on='id')
    j2['f'] = j2.fecha; j2['loc'] = np.where(j2.eq == j2.hid, 'home', 'away'); j2['riv'] = np.where(j2.eq == j2.hid, j2.aid, j2.hid); print('añadidos', j2.id.nunique()); J = pd.concat([J, j2[[c for c in J.columns if c in j2]]], ignore_index=True)
J['f'] = pd.to_datetime(J.f); J = J[J.j.notna()].drop_duplicates(['id', 'j']); J['j'] = J.j.astype('int64'); J['loc'] = (J['loc'] == 'home').astype(int); J = J[J.tipo.isin([2, 3, 5])]
J = J.sort_values(['f', 'id']).reset_index(drop=True); J['pra'] = J.pts + J.reb + J.ast
A = J[J['min'].fillna(0) > 0].copy(); g = A.groupby('j')
A['desc'] = (A.f - g.f.shift(1)).dt.days; A['ses_ult'] = g.ses.shift(1); A['eq_ult'] = g.eq.shift(1); A['nj'] = g.cumcount(); A['desc_ant'] = g.desc.shift(1)
for c in ('min', 'pts', 'reb', 'ast', 'tpm', 'pra', 'pf', 'fta', 'fga', 'stl', 'blk'):
    A['e_' + c] = g[c].transform(lambda x: x.shift(1).ewm(halflife=12, min_periods=5).mean())
A['tit_r'] = g.tit.transform(lambda x: x.astype(float).shift(1).rolling(10, min_periods=3).mean())
# ritmo de faltas a la larga (más estable): 40 partidos de vida media, encogido hacia la media
S = g[['pf', 'min']].transform(lambda x: x.shift(1).ewm(halflife=40, min_periods=5).mean()); m0 = A.pf.sum() / A['min'].sum(); A['rf'] = (S.pf * 40 + m0 * 100) / (S['min'] * 40 + 100) * 36
S = g[['fta', 'min']].transform(lambda x: x.shift(1).ewm(halflife=40, min_periods=5).mean()); A['rfta'] = S.fta / S['min'] * 36
# equipo: faltas que provoca el rival (faltas del contrario) y faltas propias
T = A.groupby(['id', 'eq', 'riv', 'f'])[['pf', 'fta', 'min']].sum().reset_index().sort_values(['f', 'id'])
P = T[['id', 'eq', 'pf']].rename(columns=dict(eq='riv', pf='pf_riv')); T = T.merge(P, on=['id', 'riv'], how='left')
dia = T.groupby('f').pf.mean(); lg = dia.shift(1).ewm(halflife=60, min_periods=3).mean(); T['lg'] = T.f.map(lg)
T['prov'] = T.groupby('eq').pf_riv.transform(lambda x: x.shift(1).ewm(halflife=20, min_periods=5).mean()) / T.lg      # el equipo «eq» provoca pf_riv
A = A.merge(T[['id', 'eq', 'prov']].rename(columns=dict(eq='riv', prov='prov_riv')), on=['id', 'riv'], how='left')
if BASE != '-':
    b = pd.read_parquet(BASE); b['id'] = b.id.astype('int64'); b = b.drop_duplicates('id').sort_values(['fecha', 'id']).reset_index(drop=True)
    b.loc[b.fouls < 20, 'fouls'] = np.nan; b.loc[b.fta < 10, 'fta'] = np.nan
    ld = b.groupby('fecha')[['fouls', 'fta']].mean().shift(1).ewm(halflife=60, min_periods=3).mean()
    b['x_fal'] = b.fouls - b.fecha.map(ld.fouls); b['x_tl'] = b.fta - b.fecha.map(ld.fta); q = tendencias(b, ['x_fal', 'x_tl']); b['tri_f'] = q.x_fal_car; b['tri_tl'] = q.x_tl_car; b['tri_n'] = q.x_fal_nmin
    b['ptri_f'] = percentil_previo(b.tri_f, b.fecha.values); b['ptri_tl'] = percentil_previo(b.tri_tl, b.fecha.values); b['lgf'] = b.fecha.map(ld.fouls); A = A.merge(b[['id', 'hid', 'sp_c', 'to_c', 'ph', 'pa', 'nper', 'fouls', 'lgf', 'tri_f', 'tri_tl', 'tri_n', 'ptri_f', 'ptri_tl', 'ofic_s']].rename(columns=dict(fouls='faltas_p')), on='id', how='left')
    A['sp'] = np.where(A['loc'] == 1, A.sp_c, -A.sp_c); A['ftri'] = 1 + A.tri_f.fillna(0) / A.lgf.fillna(42)
else: A['ftri'] = 1.; A['sp'] = np.nan
A['risk'] = A.rf * A.prov_riv.fillna(1) * A.ftri                     # faltas esperadas por 36 min en ESTE partido
A.to_parquet(OUT); print(L, len(A), A.id.nunique(), A.f.min(), A.f.max()); print(A[['min', 'pf', 'rf', 'prov_riv', 'ftri', 'risk']].describe().round(3).to_string())
