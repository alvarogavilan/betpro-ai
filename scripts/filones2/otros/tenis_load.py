# Carga tennis-data (xlsx 2020-2026 ATP/WTA) -> parquet limpio con mercados derivados. Uso: python3 -I tenis_load.py
import pandas as pd, numpy as np, glob, hashlib, os
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tenis_td.parquet')
seen = set(); frames = []
for f in sorted(glob.glob('/tmp/claude-0/td_up/*.xlsx') + glob.glob('/root/.claude/uploads/*/*.xlsx')):
    h = hashlib.md5(open(f, 'rb').read()).hexdigest()
    if h in seen: continue
    seen.add(h)
    d = pd.read_excel(f); tour = d.columns[0]; d['tour'] = tour
    frames.append(d[['tour','Date','Tournament','Series' if 'Series' in d else 'Tier','Surface','Round','Best of','Winner','Loser','WRank','LRank',
                     'W1','L1','W2','L2','W3','L3','Comment','B365W','B365L','PSW','PSL','AvgW','AvgL']].rename(columns={'Series':'lvl','Tier':'lvl'}))
d = pd.concat(frames, ignore_index=True)
n0 = len(d)
d = d.drop_duplicates(subset=['tour','Date','Winner','Loser'])
print('filas', n0, 'sin duplicados', len(d))
d = d[(d['Best of'] == 3) & (d.Comment == 'Completed')]
d = d.dropna(subset=['W1','L1','W2','L2','B365W','B365L'])
for c in ['B365W','B365L','PSW','PSL','AvgW','AvgL','WRank','LRank']: d[c] = pd.to_numeric(d[c], errors='coerce')
d = d.dropna(subset=['B365W','B365L'])
d = d[(d.B365W > 1) & (d.B365L > 1)]
d['year'] = d.Date.dt.year
for c in ['W1','L1','W2','L2','W3','L3']: d[c] = pd.to_numeric(d[c], errors='coerce')
d['nsets'] = np.where(d.W3.notna() & ((d.W3 > 0) | (d.L3 > 0)), 3, 2)
ok = ((d.nsets == 2) & (d.W1 > d.L1) & (d.W2 > d.L2)) | ((d.nsets == 3) & (d.W3 > d.L3) & ((d.W1 > d.L1) != (d.W2 > d.L2)))
print('marcadores incoherentes descartados', (~ok).sum()); d = d[ok]
iw = 1 / d.B365W; il = 1 / d.B365L
d['pw'] = iw / (iw + il)  # prob. de-vig B365 del ganador final
d['fav_is_w'] = d.pw >= 0.5
d['pfav'] = np.where(d.fav_is_w, d.pw, 1 - d.pw)
d['fav'] = np.where(d.fav_is_w, d.Winner, d.Loser); d['dog'] = np.where(d.fav_is_w, d.Loser, d.Winner)
d['oddsfav'] = np.where(d.fav_is_w, d.B365W, d.B365L); d['oddsdog'] = np.where(d.fav_is_w, d.B365L, d.B365W)
w1 = d.W1 > d.L1  # ganador del partido gano set1
d['fav_set1'] = np.where(d.fav_is_w, w1, ~w1)
w2 = d.W2 > d.L2
d['fav_set2'] = np.where(d.fav_is_w, w2, ~w2)
d['fav_win'] = d.fav_is_w
d['three'] = d.nsets == 3
def istb(a, b): return ((a == 7) & (b == 6)) | ((a == 6) & (b == 7))
d['tb'] = istb(d.W1, d.L1) | istb(d.W2, d.L2) | istb(d.W3, d.L3)
d['tb1'] = istb(d.W1, d.L1)
d['games'] = d[['W1','L1','W2','L2']].sum(axis=1) + d[['W3','L3']].fillna(0).sum(axis=1)
d['g1'] = d.W1 + d.L1
d = d.sort_values(['Date','tour']).reset_index(drop=True)
d.to_parquet(OUT)
print(d.groupby(['tour','year']).size().unstack())
print('3 sets %', d.three.mean().round(3), 'TB %', d.tb.mean().round(3))
