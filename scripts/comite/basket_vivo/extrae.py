"""Jugada a jugada (sportsdataverse) → acumulado por minuto y equipo. Uso: python3 -I extrae.py <dir_pbp> <dir_salida> <m|n|w> <años>
Salida: <liga><año>.npz con ids y X[partido, minuto, local/visitante, stat]; minuto k = todo lo ocurrido hasta el minuto k (reloj de juego, sin prórroga).
Y j<liga><año>.parquet: jugador, partido, equipo, puntos y faltas por parte."""
import sys, os
import numpy as np, pandas as pd
D, O, L = sys.argv[1:4]
ST = ['fga', 'fgm', 'tpa', 'tpm', 'fta', 'ftm', 'ore', 'dre', 'tov', 'pf', 'pts']
C = ['id', 'game_id', 'type_text', 'text', 'score_value', 'scoring_play', 'shooting_play', 'period_number', 'clock_display_value', 'home_score', 'away_score', 'team_id', 'home_team_id', 'away_team_id', 'game_date',
     'is_free_throw', 'is_foul', 'is_turnover', 'is_offensive_rebound', 'is_rebound', 'athlete_id_1']
nper, lper = {'m': (2, 20), 'n': (4, 12), 'w': (4, 10)}[L]; T = nper * lper
for y in sys.argv[4:]:
    f = f'{D}/{L}{y}.parquet'
    if not os.path.exists(f): continue
    d = pd.read_parquet(f, columns=C).drop_duplicates(['game_id', 'id']); d = d[d.period_number.between(1, nper)]
    ck = d.clock_display_value.astype(str).str.extract(r'^(?:(\d+):)?(\d+)'); s = ck[0].astype(float).fillna(0) * 60 + ck[1].astype(float)
    el = (d.period_number - 1) * lper * 60 + lper * 60 - s; d = d[el.between(0, T * 60)]; el = el[d.index]
    d['k'] = np.minimum(np.maximum(np.ceil(el / 60), (d.period_number - 1) * lper + 1), d.period_number * lper).astype(int); d['lado'] = np.where(d.team_id == d.home_team_id, 0, np.where(d.team_id == d.away_team_id, 1, -1))
    ty = d.type_text.fillna(''); tx = d.text.fillna('').str.lower(); b = lambda c: d[c].fillna(False).astype(bool)
    ft = ty.str.contains('free throw|freethrow', case=False) | b('is_free_throw'); met = b('scoring_play')
    fg = b('shooting_play') & ~ft; tr = fg & (tx.str.contains('three point|3-pt|3pt|26-foot three|three-pointer|3-point') | (d.score_value == 3) | (tx.str.extract(r'(\d+)-foot')[0].astype(float).fillna(0) >= (24 if L == 'n' else 99)))
    dre = ty.str.contains('Defensive Rebound')
    ore = ty.str.contains('Offensive Rebound')
    tov = b('is_turnover'); pf = b('is_foul') & ~ty.str.contains('Technical|Turnover') if L == 'n' else b('is_foul') & ~ty.str.contains('Technical')
    d['pv'] = np.where(ft, 1, d.score_value.fillna(0))
    V = dict(fga=fg, fgm=fg & met, tpa=tr, tpm=tr & met, fta=ft, ftm=ft & met, ore=ore, dre=dre, tov=tov, pf=pf, pts=np.where(met, d.pv, 0))
    for a, v in V.items(): d[a] = np.asarray(v, float)
    q = d[d.lado >= 0]; g = q.groupby(['game_id', 'k', 'lado'])[ST].sum()
    ids = np.sort(d.game_id.unique()); ix = {a: i for i, a in enumerate(ids)}; X = np.zeros((len(ids), T + 1, 2, len(ST)), 'f4')
    i = g.index; X[[ix[a] for a in i.get_level_values(0)], i.get_level_values(1), i.get_level_values(2)] = g.values; X = X.cumsum(1).astype('i2')
    # marcador oficial por minuto (máximo del marcador en las jugadas hasta ese minuto)
    M = np.zeros((len(ids), T + 1, 2), 'i2')
    for j, c in enumerate(('home_score', 'away_score')): z = d.groupby(['game_id', 'k'])[c].max(); M[[ix[a] for a in z.index.get_level_values(0)], z.index.get_level_values(1), j] = z.values
    M = np.maximum.accumulate(M, 1); e = d.groupby('game_id').agg(h=('home_team_id', 'first'), a=('away_team_id', 'first'), f=('game_date', 'first'), n=('k', 'size')).loc[ids]
    np.savez_compressed(f'{O}/{L}{y}.npz', ids=ids, X=X, M=M, h=e.h.values, a=e.a.values, n=e.n.values, f=pd.to_datetime(e.f).values.astype('M8[D]'))
    p = d[d.athlete_id_1.notna() & (d.lado >= 0)].copy(); p['pj'] = np.where(p.fgm + p.ftm > 0, p.pts, 0); p['fp'] = p.period_number
    a = p.groupby(['game_id', 'lado', 'athlete_id_1']).agg(pts=('pj', 'sum')).join(p[p.k <= T // 2].groupby(['game_id', 'lado', 'athlete_id_1']).agg(f1=('pf', 'sum'), s1=('pj', 'sum'))).fillna(0).reset_index(); a.to_parquet(f'{O}/j{L}{y}.parquet')
    A = X[:, T // 2].sum(1).mean(0); print(L, y, len(ids), 'jug/part', round(e.n.mean()), dict(zip(ST, A.round(1))), 'marcador', M[:, T // 2].sum(1).mean().round(1), 'igual', np.mean(np.abs(X[:, T // 2, :, -1].sum(1) - M[:, T // 2].sum(1)) <= 1).round(3), flush=True)
