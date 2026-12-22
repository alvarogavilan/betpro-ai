"""Bloque D2: precio en directo contra un modelo ajustado SOLO con 2020-24 (Polymarket: ganador, hándicap y total; todas las líneas negociadas).
Cada 60 s de juego: última compra real de cada lado en los 60 s previos; si modelo − precio con coste ≥ e → orden límite al precio visto + 0,01,
que solo se llena con una compra real entre +60 y +240 s. Una apuesta por partido y variante (la primera). Uso: python3 directo_modelo.py <dir>"""
import pickle, sys
import duckdb, numpy as np, pandas as pd
from comun import Bloque, fase, ganancia
from estado import carga
S = sys.argv[1]; M = pickle.load(open(S + '/modelo.pkl', 'rb'))
K = pd.read_parquet(S + '/pmk.parquet'); K = K[K.mt.isin(['moneyline', 'spreads', 'totals']) & ((K.mt == 'totals') | (K.ah >= 0)) & ((K.mt == 'moneyline') | (K.l.abs() % 1 == .5))]
K = K[(K.mt != 'totals') | (K.a == 'Over')]
c = duckdb.connect(); c.register('k', K[['id']].astype('int64')); T = c.execute(f"select t.mid,t.gid,t.t,t.l,t.p from '{S}/pmb.parquet' t join k on k.id=t.mid order by t.mid,t.l,t.t").df()
key = T.mid.values.astype('int64') * 2 + T.l.values; ini = np.flatnonzero(np.r_[True, key[1:] != key[:-1]]); fin = np.r_[ini[1:], len(T)]
IX = {k: (a, b) for k, a, b in zip(key[ini], ini, fin)}; tt, tp = T.t.values, T.p.values; por = {g: d for g, d in K.groupby('gid')}
G, P, _ = carga(S, set(por)); C = []
for g, d in P.items():
    r = G.loc[g]
    if not (r.sp_c == r.sp_c and r.to_c == r.to_c): continue
    e = d[(d.per <= 4) & (d.s > 20)]
    if e.empty: continue
    t, s = e.t.values, e.s.values; m, q = (e.sh - e.sa).values, (e.sh + e.sa).values
    ck = np.unique(np.searchsorted(-s, -np.arange(2820, 20, -60)).clip(0, len(s) - 1))
    for mk in por[g].itertuples():
        for l in (0, 1):
            ab = IX.get(int(mk.id) * 2 + l)
            if not ab: continue
            x = tt[ab[0]:ab[1]]; j = np.searchsorted(x, t[ck], side='right') - 1; ok = (j >= 0) & (t[ck] - x[j] <= 60)
            for i, jj in zip(ck[ok], j[ok]): C.append((g, 'MST'['moneyline spreads totals'.split().index(mk.mt)], mk.id, l, mk.ah, mk.l, t[i], s[i], m[i], q[i], tp[ab[0] + jj], mk.ra if l == 0 else mk.rb, r.sp_c, r.to_c, r.fecha))
C = pd.DataFrame(C, columns='g mt mid l ah lin t s m q p gana sp to fecha'.split()); print('candidatos', len(C), C.mt.value_counts().to_dict())
def fg(s, m, l0): return np.c_[s, m, l0, 0 * s, m / np.sqrt(s + 15), l0 * np.sqrt(np.minimum(s, 2880) / 2880)]
def ft(s, am, to, f): e = to * s / 2880; return np.c_[s, am, to, f - e, (f - e) / np.sqrt(s + 30), f]
def fm(s, m, sp, x): e = m - sp * s / 2880; return np.c_[s, m, sp, x - e, (x - e) / np.sqrt(s + 15), x]
C['q_'] = np.nan; loc = (C.ah == 1) == (C.l == 0)
k = C.mt == 'M'; a = M['mg'].predict(fg(C.s[k].values, C.m[k].values, -C.sp[k].values * M['K'])); C.loc[k, 'q_'] = np.where(loc[k], a, 1 - a)
k = C.mt == 'T'; f = (C.lin - C.q)[k].values; a = np.where(f < 0, 1, M['mt'].predict(ft(C.s[k].values, C.m[k].abs().values, C.to[k].values, f))); C.loc[k, 'q_'] = np.where(C.l[k] == 0, a, 1 - a)
k = C.mt == 'S'; x = np.where(C.ah == 1, -C.lin, C.lin)[k]; a = M['mm'].predict(fm(C.s[k].values, C.m[k].values, C.sp[k].values, x)); C.loc[k, 'q_'] = np.where(loc[k], a, 1 - a)
C['c'] = C.p + .01 + .05 * C.p * (1 - C.p); C['e'] = C.q_ - C.c; C.to_parquet(S + '/c_d2.parquet')
C['et'] = np.where(C.mt == 'M', fase(C.fecha, 'dinero'), fase(C.fecha, 'mercado'))
u = C[C.et < 2]; print('calibración (ENTRENO+ELEGIR): Brier modelo / precio', {mt: (round(((d.q_ - d.gana) ** 2).mean(), 4), round(((d.p - d.gana) ** 2).mean(), 4)) for mt, d in u.groupby('mt')})
B = Bloque('D2 · modelo contra precio en directo'); C = C[(C.p >= .05) & (C.p <= .95)].sort_values(['g', 't']); NM = dict(M='ganador', S='hándicap', T='total')
def llena(r):
    a, b = IX[int(r.mid) * 2 + int(r.l)]; x = tt[a:b]; i, j = np.searchsorted(x, r.t + 60), np.searchsorted(x, r.t + 240); o = np.flatnonzero(tp[a + i:a + j] <= r.p + .01 + 1e-6)
    return tp[a + i + o[0]] if len(o) else np.nan
SEG = {'cualquier momento': lambda d: d.s > 0, '1.ª parte': lambda d: d.s > 1440, '3.er cuarto': lambda d: (d.s <= 1440) & (d.s > 720), 'último cuarto': lambda d: d.s <= 720,
       'precio < 0,35': lambda d: d.p < .35, 'precio 0,35-0,65': lambda d: (d.p >= .35) & (d.p <= .65), 'precio > 0,65': lambda d: d.p > .65}
for mt in 'MST':
    D = C[C.mt == mt]; LADOS = {'': D.l >= 0} if mt != 'T' else {'Más ': D.l == 0, 'Menos ': D.l == 1}
    for ln, lm in LADOS.items():
        for e in (.03, .06, .10):
            for sn, sf in SEG.items():
                d = D[lm & (D.e >= e) & sf(D)].sort_values(['g', 't', 'e'], ascending=[True, True, False]).drop_duplicates('g')
                px = np.array([llena(r) for r in d.itertuples()]); y = np.array([ganancia(p, w, 'p') if p == p else np.nan for p, w in zip(px, d.gana)])
                B.var(NM[mt], f'{NM[mt]} {ln}modelo ≥{e:.2f}, {sn}', y, d.g, d.et)
B.resumen()
