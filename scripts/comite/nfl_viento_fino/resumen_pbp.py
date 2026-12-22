"""Resume el play-by-play de nflverse (2006-2026) por partido: puntos por mitad, FG/XP intentados y anotados, FG por distancia,
puntos de patada vs touchdowns, y por equipo. Uso: python3 resumen_pbp.py <dir_pbp_parquet> <salida.csv>"""
import sys, glob, pandas as pd
cols = ['game_id', 'season', 'qtr', 'posteam', 'home_team', 'away_team', 'field_goal_attempt', 'field_goal_result', 'kick_distance',
        'extra_point_attempt', 'extra_point_result', 'two_point_attempt', 'punt_attempt', 'touchdown', 'total_home_score', 'total_away_score',
        'game_half', 'play_type', 'pass_attempt', 'rush_attempt', 'sack']
filas = []
for fn in sorted(glob.glob(sys.argv[1] + '/pbp_*.parquet')):
    d = pd.read_parquet(fn, columns=cols)
    for gid, g in d.groupby('game_id'):
        g = g.sort_values(['qtr']).reset_index(drop=True)
        h1 = g[g.game_half == 'Half1']
        hs1 = h1.total_home_score.max() if len(h1) else 0; as1 = h1.total_away_score.max() if len(h1) else 0
        hsf, asf = g.total_home_score.max(), g.total_away_score.max()
        r = {'game_id': gid, 'h1_home': hs1, 'h1_away': as1, 'fin_home': hsf, 'fin_away': asf}
        for lado in ('home', 'away'):
            t = g[lado + '_team'].iloc[0]; e = g[g.posteam == t]
            fg = e[e.field_goal_attempt == 1]
            r[f'fga_{lado}'] = len(fg); r[f'fgm_{lado}'] = int((fg.field_goal_result == 'made').sum())
            for a, b in ((0, 40), (40, 50), (50, 99)):
                s = fg[(fg.kick_distance >= a) & (fg.kick_distance < b)]
                r[f'fga{a}_{lado}'] = len(s); r[f'fgm{a}_{lado}'] = int((s.field_goal_result == 'made').sum())
            xp = e[e.extra_point_attempt == 1]
            r[f'xpa_{lado}'] = len(xp); r[f'xpm_{lado}'] = int((xp.extra_point_result == 'good').sum())
            r[f'td_{lado}'] = int(((e.touchdown == 1)).sum())
            r[f'punt_{lado}'] = int((e.punt_attempt == 1).sum())
            r[f'pase_{lado}'] = int((e.pass_attempt == 1).sum()); r[f'carrera_{lado}'] = int((e.rush_attempt == 1).sum())
        filas.append(r)
    print(fn, len(filas), flush=True)
pd.DataFrame(filas).to_csv(sys.argv[2], index=False)
