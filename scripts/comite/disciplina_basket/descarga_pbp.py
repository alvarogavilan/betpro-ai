"""Jugada a jugada de ESPN ya recopilado por sportsdataverse (GitHub, datos abiertos), compactado.
Uso: descarga_pbp.py <parquet_entrada> <parquet_salida> <todo|faltas>   (faltas = solo faltas, técnicas y expulsiones)"""
import sys, pyarrow.parquet as pq, pandas as pd
a, b, q = sys.argv[1:4]; f = pq.ParquetFile(a); N = set(f.schema_arrow.names); print(sorted(N))
C = [c for c in 'game_id sequence_number game_play_number period_number qtr start_quarter_seconds_remaining clock_display_value type_text text home_score away_score scoring_play score_value team_id athlete_id_1 athlete_id_2 athlete_id_3 wallclock season season_type home_team_id away_team_id game_date'.split() if c in N]
F = 'oul|jection|jected|echnical|lagrant'; R = []
for i in range(f.num_row_groups):
    d = f.read_row_group(i, columns=C).to_pandas(); t = d.type_text.fillna('').astype(str); x = d.text.fillna('').astype(str) if 'text' in d else t
    k = t.str.contains(F) | x.str.contains(F)
    if 'text' in d: d['text'] = x.where(k, None)
    R.append(d[k] if q == 'faltas' else d[k | ~t.str.contains('Timeout')])
d = pd.concat(R); d.to_parquet(b, compression='zstd', index=False); print(a, len(d), d.game_id.nunique()); print(d.type_text.value_counts().head(70).to_string()); print(d.head(3).T.to_string())
