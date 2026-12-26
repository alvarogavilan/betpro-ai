"""Hora real (unix) de la última jugada de cada minuto de juego y siglas de los equipos. Uso: python3 -I horas.py <dir_pbp> <salida.pkl> <liga> <años>"""
import sys, numpy as np, pandas as pd
D, O, L = sys.argv[1:4]; nper, lper = {'m': (2, 20), 'n': (4, 12), 'w': (4, 10)}[L]; T = nper * lper; R = []
for y in sys.argv[4:]:
    d = pd.read_parquet(f'{D}/{L}{y}.parquet', columns=['id', 'game_id', 'wallclock', 'period_number', 'clock_display_value', 'home_team_abbrev', 'away_team_abbrev', 'home_team_name', 'away_team_name', 'game_date', 'home_score', 'away_score']).drop_duplicates(['game_id', 'id'])
    ck = d.clock_display_value.astype(str).str.extract(r'^(?:(\d+):)?(\d+)'); s = ck[0].astype(float).fillna(0) * 60 + ck[1].astype(float); d['w'] = pd.to_datetime(d.wallclock, utc=True, errors='coerce').dt.as_unit('s').astype('int64')
    d.loc[d.w < 10 ** 9, 'w'] = np.nan; d['w'] = d.w.astype(float); el = (d.period_number - 1) * lper * 60 + lper * 60 - s
    d['k'] = np.where(d.period_number > nper, T + 1, np.minimum(np.maximum(np.ceil(el / 60), (d.period_number - 1) * lper + 1), d.period_number * lper)); d = d[d.k.notna() & d.w.notna()]; d['k'] = d.k.astype(int)
    W = d.groupby(['game_id', 'k']).w.max().unstack().reindex(columns=range(1, T + 2)); w1 = d.groupby(['game_id', 'k']).w.min().unstack().reindex(columns=range(1, T + 2))
    e = d.groupby('game_id').agg(ha=('home_team_abbrev', 'first'), aa=('away_team_abbrev', 'first'), hn=('home_team_name', 'first'), an=('away_team_name', 'first'), f=('game_date', 'first'), ph=('home_score', 'max'), pa=('away_score', 'max'), ini=('w', 'min'), fin=('w', 'max'), np_=('period_number', 'max'))
    e['W'] = list(W.cummax(axis=1).values); e['ini2'] = w1[T // 2 + 1]; e = e.reset_index().rename(columns={'game_id': 'id'}); e['id'] = e.id.astype(int); R.append(e)
    x = np.array(list(e.W)); print(L, y, len(e), 'dura min', ((e.fin - e.ini) / 60).describe()[['25%', '50%', '75%']].round().tolist(), 'descanso min', ((e.ini2 - x[:, T // 2 - 1]) / 60).describe()[['5%' if False else '25%', '50%', '75%']].round(1).tolist())
pd.concat(R).to_pickle(O)
