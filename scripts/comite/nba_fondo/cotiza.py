"""Acceso a precios: Kalshi (velas con bid/ask) y Polymarket (compras de tomador)."""
import glob, re
import duckdb, numpy as np, pandas as pd
from jugadores import norm


class Kalshi:
    def __init__(s, S, tids, desde=None):
        fs = sorted(glob.glob(S + '/kv_m_*.parquet')); c = duckdb.connect(); c.execute("set memory_limit='6GB'"); c.register('t', pd.DataFrame({'tid': np.asarray(tids, 'int32')}))
        r = c.execute(f"select tid,ts,b,a,v from read_parquet({fs}) join t using(tid) order by tid,ts").fetchnumpy()
        s.ts, s.b, s.a, s.v = r['ts'].astype('int64'), np.ma.filled(r['b'], np.nan) / 100, np.ma.filled(r['a'], np.nan) / 100, r['v']; tid = np.ma.getdata(r['tid']).astype('int64')
        i = np.flatnonzero(np.r_[True, tid[1:] != tid[:-1]]) if len(tid) else np.array([], int); s.ix = {k: (a, b) for k, a, b in zip(tid[i], i, np.r_[i[1:], len(tid)])}

    def cot(s, tid, t):
        """(compra, venta) vigente en t; nan si no hay."""
        ab = s.ix.get(int(tid))
        if ab is None: return np.nan, np.nan
        j = np.searchsorted(s.ts[ab[0]:ab[1]], t, side='right') - 1
        if j < 0: return np.nan, np.nan
        b, a = s.b[ab[0] + j], s.a[ab[0] + j]; return (b, a) if a > b and a < 1 and b > 0 else (b if b > 0 else np.nan, a if 0 < a < 1 else np.nan)


class Poly:
    def __init__(s, S, mids):
        c = duckdb.connect(); c.register('k', pd.DataFrame({'mid': np.asarray(mids, 'int32')}))
        r = c.execute(f"select mid,l,t,p from '{S}/pmb.parquet' join k using(mid) order by mid,l,t").fetchnumpy(); key = np.ma.getdata(r['mid']).astype('int64') * 2 + np.ma.getdata(r['l']); s.t, s.p = np.ma.getdata(r['t']).astype('int64'), np.ma.getdata(r['p'])
        i = np.flatnonzero(np.r_[True, key[1:] != key[:-1]]); s.ix = {k: (a, b) for k, a, b in zip(key[i], i, np.r_[i[1:], len(key)])}

    def compra(s, mid, l, t0, t1, lim=1.):
        ab = s.ix.get(int(mid) * 2 + int(l))
        if ab is None: return np.nan
        i, j = np.searchsorted(s.t[ab[0]:ab[1]], [t0, t1]); p = s.p[ab[0] + i:ab[0] + j]; p = p[p <= lim + 1e-6]; return p[0] if len(p) else np.nan


KS = {'PTS': 'pts', 'REB': 'reb', 'AST': 'ast', '3PT': 'tpm', 'STL': 'stl', 'BLK': 'blk'}
PS = {'points': 'pts', 'rebounds': 'reb', 'assists': 'ast', 'threes': 'tpm', 'steals': 'stl', 'blocks': 'blk'}


def props_kalshi(S, J):
    k = pd.read_parquet(S + '/km.parquet'); k = k[k.s.isin(KS) & k.id.notna()].copy(); k['c'] = k.s.map(KS); k['id'] = k.id.astype(int)
    n = k.yes_sub_title.fillna(k.title).str.replace(r'(:| records| scores).*$', '', regex=True); k['nn'] = n.map(norm); k['x'] = pd.to_numeric(k.floor_strike, errors='coerce')
    x2 = pd.to_numeric(k.ticker.str.rsplit('-', n=1).str[1], errors='coerce') - .5; k['x'] = np.where(x2.notna(), x2, k.x)
    r = k.merge(J[['id', 'j', 'nn']].drop_duplicates(['id', 'nn']), on=['id', 'nn'], how='left'); print('props Kalshi con jugador', r.j.notna().mean().round(4), list(r[r.j.isna()].nn.value_counts().index[:12])); return r[r.j.notna()]


def props_poly(S, J):
    k = pd.read_parquet(S + '/pmk.parquet'); k = k[k.mt.isin(PS)].copy(); k['c'] = k.mt.map(PS); k['nn'] = k.q.str.split(r':| Total ', regex=True).str[0].map(norm); k['x'] = k.l; k = k.drop(columns=['id']).assign(mid=k.id, id=k.gid)
    r = k.merge(J[['id', 'j', 'nn']].drop_duplicates(['id', 'nn']), on=['id', 'nn'], how='left'); print('props Polymarket con jugador', r.j.notna().mean().round(4), list(r[r.j.isna()].nn.value_counts().index[:12])); return r[r.j.notna()]
