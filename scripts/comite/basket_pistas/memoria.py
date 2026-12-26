# Familias A y A2 en NBA y WNBA. Uso: python3 memoria.py <base.pkl>
import sys, numpy as np, pandas as pd
from motor import *
B = pd.read_pickle(sys.argv[1])
PAC = {'CA', 'WA', 'OR', 'NV'}; MON = {'CO', 'UT'}; CEN = {'TX', 'OK', 'TN', 'IL', 'WI', 'MN', 'LA', 'MO', 'AL'}
def tz(e): return 'America/Los_Angeles' if e in PAC else 'America/Denver' if e in MON else 'America/Phoenix' if e == 'AZ' else 'America/Chicago' if e in CEN else 'America/New_York'
for lig, D, c1, c2 in (('NBA', B['nba'][B['nba'].tipo != 1], 2016, 2020), ('WNBA', B['wnba'][B['wnba'].tipo != 1], 2021, 2023)):
    D = apuestas(D.reset_index(drop=True).copy()); D['f'] = fases(D, c1, c2); print(f'\n=== {lig}: {len(D)} partidos, por fase', D[D.to.notna()].f.value_counts().to_dict(), '| Menos', tx(inf(D.uM[D.f < 3])), '| Más', tx(inf(D.uO[D.f < 3])))
    h = pd.Series('', D.index); hl = pd.Series(np.nan, D.index); ds = hl.copy()
    D['z_'] = [tz(e) for e in D.est]
    for z, g in D.groupby('z_'): l = g.t.dt.tz_convert(z); hl[g.index] = l.dt.hour; ds[g.index] = l.dt.dayofweek
    s = lambda *c: pd.Series(['|'.join(map(str, x)) for x in zip(*c)], D.index)
    C = {'pista': D.sede.astype(str), 'local temporada': s(D.h, D.temp), 'visitante temporada': s(D.a, D.temp), 'pareja': s(np.minimum(D.h.astype(int), D.a.astype(int)), np.maximum(D.h.astype(int), D.a.astype(int)))}
    if lig == 'NBA': C |= {'hora local': s(hl), 'día y hora': s(ds, hl)}
    for c, k in C.items():
        for vm in (730, 1e9):
            if 'temporada' in c and vm == 730: continue
            for K in (10, 40):
                p = memo(k, D.dia, D.z, vm, K); m = ~np.isnan(p) & D.z.notna() & (D.f < 3)
                print(f'{c:20s} vm {vm:.0f} K {K} corr {np.corrcoef(p[m], D.z[m])[0, 1]:+.3f}'); cola(f'{lig} {c} vm{vm:.0f} K{K}', D, p, siempre=True)
    # A2 puntería de los visitantes en la pista frente a su media previa de la temporada
    for nm, a, b, K0 in (('tiros libres', 'ftm_a', 'fta_a', 60), ('triples', 'tm_a', 'ta_a', 60)):
        x = D[['temp', 'dia', 'a', 'h', 'ftm_a', 'fta_a', 'tm_a', 'ta_a', 'ftm_h', 'fta_h', 'tm_h', 'ta_h']].copy(); lg = D.groupby('temp').apply(lambda g: g[a].sum() / max(1, g[b].sum())); L = x.temp.map(lg)
        o = np.full(len(D), np.nan); H = {}
        for i, r in enumerate(x.itertuples()):
            ka, kh = (r.temp, r.a), (r.temp, r.h); m_, n_ = H.get(ka, (0, 0)); v, w = getattr(r, a), getattr(r, b)
            if w == w and w > 0: o[i] = v - w * (m_ + K0 * L[i]) / (n_ + K0); H[ka] = (m_ + v, n_ + w)
            v, w = getattr(r, a[:-1] + 'h'), getattr(r, b[:-1] + 'h')
            if w == w and w > 0: m_, n_ = H.get(kh, (0, 0)); H[kh] = (m_ + v, n_ + w)
        for vm in (730, 1e9):
            for K in (10, 40):
                p = memo(D.sede.astype(str), D.dia, o, vm, K); m = ~np.isnan(p) & D.z.notna() & (D.f < 3); m2 = m & ~np.isnan(o)
                print(f'puntería {nm} vm {vm:.0f} K {K} se repite (corr con el siguiente) {np.corrcoef(p[m2], o[m2])[0, 1]:+.3f} · corr con puntos−línea {np.corrcoef(p[m], D.z[m])[0, 1]:+.3f}'); cola(f'{lig} puntería {nm} vm{vm:.0f} K{K}', D, p, siempre=True)
fin()
