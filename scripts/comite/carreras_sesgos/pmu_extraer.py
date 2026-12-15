"""PMU (zone-turf, dataset PMU-AI PMU-COURSES) -> tabla por participante.
Uso: python3 -I pmu_extraer.py <dir_con_PMU-RACES-*.parquet> <salida.parquet>
Columnas: fecha, hora, hipodromo, race_id, disciplina, distancia, cuerda, n, num, cajon (draw_number), caballo,
ojeras (0 nada / 1 orejeras / 2 australianas), cuota_final (pmu_odds), cuota_1 (primera cifra de 'opinion' = cuota de
referencia de la mañana), puesto, div_g (dividendo simple ganador por 1 €), div_p (simple colocado)."""
import sys, glob, json
import pyarrow.parquet as pq, pandas as pd
filas = []
for f in sorted(glob.glob(f'{sys.argv[1]}/PMU-RACES-*.parquet')):
    pf = pq.ParquetFile(f)
    for rg in range(pf.num_row_groups):
        t = pf.read_row_group(rg, columns=['date', 'start_time', 'hippodrome', 'race_id', 'discipline', 'distance_m', 'track_direction',
                                           'participant_count', 'participants_json', 'results_json', 'payouts_json']).to_pylist()
        for r in t:
            try:
                parts = json.loads(r['participants_json'] or '[]'); res = json.loads(r['results_json'] or '[]'); pays = json.loads(r['payouts_json'] or '[]')
            except Exception:
                continue
            g = {}; pl = {}
            for p in pays:
                if p.get('product') != 'Simple': continue
                try: k = int(str(p.get('combination')).strip())
                except Exception: continue
                if p.get('type') == 'gagnant': g[k] = max(g.get(k, 0), p.get('payout_for_1_eur') or 0)
                elif str(p.get('type', '')).startswith('plac'): pl[k] = max(pl.get(k, 0), p.get('payout_for_1_eur') or 0)
            if not g: continue
            rk = {x.get('runner_number'): x.get('finish_rank') for x in res}
            for p in parts:
                eq = [e.get('class', '') for e in (p.get('equipment') or []) if isinstance(e, dict)]
                op = str(p.get('opinion') or '').split()
                try: c1 = float(op[0]) if op else None
                except Exception: c1 = None
                n = p.get('runner_number')
                filas.append((r['date'], r['start_time'], r['hippodrome'], r['race_id'], r['discipline'], r['distance_m'], r['track_direction'],
                              r['participant_count'], n, p.get('draw_number'), p.get('horse_id'),
                              2 if 'oeillere-australienne' in eq else (1 if 'oeillere' in eq else 0),
                              p.get('pmu_odds'), c1, rk.get(n), g.get(n, 0.0), pl.get(n, 0.0)))
    print(f, len(filas), flush=True)
D = pd.DataFrame(filas, columns=['fecha', 'hora', 'hipodromo', 'race_id', 'disciplina', 'distancia', 'cuerda', 'n', 'num', 'cajon', 'caballo',
                                 'ojeras', 'cuota_final', 'cuota_1', 'puesto', 'div_g', 'div_p'])
D = D.drop_duplicates(['race_id', 'num'])
D.to_parquet(sys.argv[2])
print(D.shape, D.fecha.min(), D.fecha.max())
