"""velas_*.jsonl.gz → tablas: km.parquet (mercado↔partido ESPN) y kv_h/kv_m.parquet (tid, ts, bid, ask, vol).
Uso: python3 tablas_kalshi.py <dir_trabajo> <rec|hist>"""
import glob, gzip, json, sys
import numpy as np, pandas as pd, pyarrow as pa, pyarrow.parquet as pq
S, Q = sys.argv[1], sys.argv[2]
AB = {'GSW': 'GS', 'NYK': 'NY', 'SAS': 'SA', 'NOP': 'NO', 'UTA': 'UTAH', 'WAS': 'WSH'}
K = pd.read_parquet(S + '/kal/kl.parquet'); K['g'] = K.ticker.str.split('-').str[1]
G = pd.read_parquet(S + '/g.parquet'); G = G[G.tipo.isin([2, 3, 5])]
inv = {v: k for k, v in AB.items()}; G['kg'] = pd.to_datetime(G.fecha).dt.strftime('%y%b%d').str.upper() + G.a.map(lambda x: inv.get(x, x)) + G.h.map(lambda x: inv.get(x, x))
d = G[G.kg.duplicated(keep=False)]; print('repetidos', d[['id', 'kg', 'ph', 'npbp', 'sp']].to_string()); G = G.sort_values('npbp').drop_duplicates('kg', keep='last')
K['id'] = K.g.map(G.set_index('kg').id); K['tid'] = np.arange(len(K))
K['y'] = np.where(K.result == 'yes', 1.0, np.where(K.result == 'no', 0.0, pd.to_numeric(K.settlement_value_dollars, errors='coerce')))
sin = K[K.id.isna()].g.value_counts(); print('sin partido', len(sin), list(sin.index[:12]))
K[['tid', 'ticker', 'g', 's', 'id', 'title', 'yes_sub_title', 'floor_strike', 'y', 'open_time', 'h', 'volume_fp']].to_parquet(S + '/km.parquet')
T = dict(zip(K.ticker, K.tid)); W = {c: pq.ParquetWriter(f'{S}/kv_{c}_{Q}.parquet', pa.schema([('tid', pa.int32()), ('ts', pa.int32()), ('b', pa.float32()), ('a', pa.float32()), ('v', pa.float32())])) for c in 'hm'}
def echa(c, B):
    if B: x = np.array(B, dtype=float); W[c].write_table(pa.table({'tid': x[:, 0].astype('i4'), 'ts': x[:, 1].astype('i4'), 'b': x[:, 2].astype('f4'), 'a': x[:, 3].astype('f4'), 'v': x[:, 4].astype('f4')}))
n = 0; B = dict(h=[], m=[])
for f in sorted(glob.glob(f'{S}/velas/velas_{Q}_*.jsonl.gz')):
    try:
        for l in gzip.open(f, 'rt'):
            r = json.loads(l); t = T.get(r['k'])
            if t is None: continue
            for c in 'hm':
                B[c] += [(t, x[0], np.nan if x[1] is None else x[1], np.nan if x[2] is None else x[2], x[3]) for x in r[c]]
                if len(B[c]) > 1_000_000: echa(c, B[c]); n += len(B[c]); B[c] = []
    except EOFError: print('cortado', f)
for c in 'hm': echa(c, B[c]); n += len(B[c]); W[c].close()
print('filas', n)
