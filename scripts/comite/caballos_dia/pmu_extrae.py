"""PMU (zone-turf, release caballos_pmu__PMU-AI__PMU-COURSES-DATASET.zip) -> participantes de galope con cajón, jinete, peso y llegada.
Uso: python -I pmu_extrae.py <zip> <salida.parquet>"""
import sys, json, zipfile, io, pandas as pd, pyarrow.parquet as pq, tempfile, os
z = zipfile.ZipFile(sys.argv[1]); F = []; tmp = tempfile.mkdtemp(dir=os.path.dirname(sys.argv[2]))
C = ['date', 'start_time', 'hippodrome', 'meeting_id', 'race_id', 'discipline', 'distance_m', 'track_direction', 'course_description_detail', 'participants_json', 'results_json', 'payouts_json']
for nf in sorted(x for x in z.namelist() if 'PMU-RACES' in x and x.endswith('.parquet')):
    p = z.extract(nf, tmp); pf = pq.ParquetFile(p)
    for b in pf.iter_batches(batch_size=1000, columns=C):
        for r in b.to_pylist():
            if 'rot' in str(r['discipline']): continue
            try: pa, rs, py = (json.loads(r[c] or '[]') for c in ('participants_json', 'results_json', 'payouts_json'))
            except Exception: continue
            g = {}
            for q in py:
                if q.get('product') == 'Simple' and q.get('type') == 'gagnant':
                    try: k = int(str(q.get('combination')).strip())
                    except Exception: continue
                    g[k] = max(g.get(k, 0), q.get('payout_for_1_eur') or 0)
            if not g: continue
            R = {x.get('runner_number'): x for x in rs}
            for q in pa:
                n = q.get('runner_number'); x = R.get(n) or {}; op = str(q.get('opinion') or '').split()
                try: c1 = float(op[0])
                except Exception: c1 = None
                F.append((r['date'], r['start_time'], r['hippodrome'], r['meeting_id'], r['race_id'], r['discipline'], r['distance_m'], r['track_direction'], r['course_description_detail'], n, q.get('draw_number'), q.get('horse_id'),
                          q.get('jockey_id') or x.get('jockey_id'), q.get('trainer_id') or x.get('trainer_id'), q.get('weight_kg') or x.get('weight_kg'), q.get('pmu_odds'), c1, x.get('finish_rank'), x.get('finish_rank_raw'), x.get('gap_or_time'), g.get(n, 0.0), q.get('jockey_id'), q.get('trainer_id'), q.get('weight_kg')))
    os.remove(p); print(nf[-12:], len(F), flush=True)
D = pd.DataFrame(F, columns='fecha hora hip mid rid disc dist cuerda desc num cajon caballo jinete entrenador peso cuota cuota1 puesto praw gap div jp ep pp'.split()).drop_duplicates(['rid', 'num'])
for c in ('peso', 'cajon', 'cuota', 'div', 'puesto'): D[c] = pd.to_numeric(D[c], errors='coerce')
for c in ('gap', 'praw'): D[c] = D[c].astype(str)
D.to_parquet(sys.argv[2]); print(D.shape, D.fecha.min(), D.fecha.max()); print(D.notna().mean().round(3).to_dict()); print(D.disc.value_counts().to_dict()); print(D.drop_duplicates('rid').hip.value_counts().head(60).to_dict()); print(D.desc.sample(8, random_state=1).tolist(), D.gap.value_counts().head(20).to_dict())
