# Familia N. Uso: python3 temporal.py <base.pkl> <ncaab.pkl> <basket__nieve_pabellon.csv.gz> [ncaaw.pkl]
import sys, numpy as np, pandas as pd
from motor import *
NV = pd.read_csv(sys.argv[3], dtype={'sede': str}); NV['fecha'] = pd.to_datetime(NV.fecha.astype(str)); NV = NV.drop_duplicates(['sede', 'fecha']).set_index(['sede', 'fecha'])
def pega(D):
    o = {}
    for k in (-1, 0, 6, 7): x = NV.reindex(pd.MultiIndex.from_arrays([D.sede.astype(str), D.fecha + pd.Timedelta(days=k)])); o[k] = x
    n = lambda a, b: (np.nan_to_num(o[a].nieve.values) + np.nan_to_num(o[b].nieve.values)) / 10
    D['cm'] = np.where(np.isnan(o[-1].nieve.values) & np.isnan(o[0].nieve.values), np.nan, n(-1, 0)); D['cm7'] = n(6, 7); D['tm'] = o[0].tmin.values
    return D
def todo(nom, D):
    D = pega(D); print(f'\n=== {nom}: {len(D)} partidos, con dato {D.cm.notna().mean():.0%}, por fase', {c: D[D.cm >= c].f.value_counts().sort_index().to_dict() for c in (5, 10, 20)}, '| frío', {c: int((D.tm <= c).sum()) for c in (-10, -18)})
    for t, s in [(f'nieve ≥{c} cm', D.cm >= c) for c in (5, 10, 20)] + [(f'mínima ≤{c} °C', D.tm <= c) for c in (-10, -18)]:
        m = s & (D.f < 3) & D.to.notna(); print(f'  {t}: puntos − línea {D.z[m].mean():+.2f} ± {D.z[m].std() / max(1, m.sum()) ** .5:.2f}; margen local + hándicap {(D.ph - D.pa + D.sp)[m].mean():+.2f}')
        for u in ('uM', 'uO', 'uH', 'uV'): fila(f'{nom} {t}', D, s.values, u, siempre=True)
    n0 = N[0]; print('  placebo (nieve 7 días después, no cuenta como variante)')
    for c in (5, 10): 
        for u in ('uM', 'uH', 'uV'): r = [inf(D[u][(D.f == x) & (D.cm7 >= c)]) for x in (1, 2)]; print(f'    ≥{c} cm {u}', ' | '.join(map(tx, r)))
    return D
A = pd.read_pickle(sys.argv[1])['nba']; A = apuestas(A[A.tipo != 1].reset_index(drop=True).copy()); A['f'] = fases(A, 2016, 2020); todo('NBA', A)
def uni(p):
    Q = pd.read_pickle(p); Q['pts'] = Q.ph + Q.pa; Q['fecha'] = pd.to_datetime(Q.fecha); Q = Q[Q.to.between(90, 220) & (Q.pts >= 70)].sort_values(['fecha', 't']).reset_index(drop=True)
    for c in ('qu', 'qo', 'qh', 'qa'): Q[c] = pd.to_numeric(Q[c], errors='coerce'); Q[c] = Q[c].where(Q[c].between(1.6, 2.3), 1.909)
    Q['sp'] = Q.sp.where(Q.sp.abs() < 45); Q = apuestas(Q); Q['f'] = np.where(Q.temp <= 2015, 1, np.where(Q.temp <= 2019, 2, 3)); return Q
todo('NCAAB', uni(sys.argv[2]))
fin()
