"""Trío y tiros libres por partido universitario. Uso: caja_uni.py <dir nbaest> <salida.pkl>"""
import sys, glob, gzip, json, pandas as pd
F = []
def fta(b):
    for k, v in (b or {}).items():
        if k.startswith('freeThrowsMade'):
            try: return float(str(v).split('-')[1])
            except (IndexError, ValueError): return None
for f in sorted(glob.glob(sys.argv[1] + '/nbaest__espn_ncaab_*.jsonl.gz')):
    for l in gzip.open(f, 'rt'):
        x = json.loads(l); b = x.get('box') or {}; o = [q.get('n') for q in x.get('ofic') or [] if q.get('n')]
        F.append((int(x['id']), tuple(sorted(set(o))[:3]), fta(b.get('home')), fta(b.get('away')), bool(x.get('conf'))))
pd.DataFrame(F, columns=['id', 'ref', 'fth', 'fta_', 'cf']).drop_duplicates('id').to_pickle(sys.argv[2]); print(len(F))
