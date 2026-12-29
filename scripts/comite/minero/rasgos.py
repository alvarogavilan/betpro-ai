"""Rasgos previos al partido, sin fuga: la memoria se actualiza al acabar cada día. Uso: rasgos.py <base.pkl> <salida.pkl>"""
import sys, numpy as np, pandas as pd
from collections import defaultdict
D = pd.read_pickle(sys.argv[1]); D = D[D.ph.notna() & D.pa.notna() & ~D.liga.str.contains('pretemporada')].copy(); D['t'] = pd.to_datetime(D.t, utc=True); D = D.sort_values(['t', 'id']).drop_duplicates(['liga', 'id']).reset_index(drop=True)
D['pts'] = D.ph + D.pa; D['mar'] = D.ph - D.pa; D['zt'] = D.pts - D.to; D['zs'] = D.mar + D.sp; D['zo'] = D.pts - D.toap   # sp: línea del local (negativa = favorito)
D['dia'] = (pd.to_datetime(D.d) - pd.Timestamp('2000-01-01')).dt.days
for c, g in D.groupby('liga'):
    for k in ('zt', 'zs', 'zo'): s = np.nanstd(g[k]); D.loc[g.index, k + 'n'] = (g[k] / s).clip(-3, 3)
D['ov'] = D.per > D.groupby('liga').per.transform('median')
D['temp'] = np.where(D.liga.isin(['wnba', 'college-baseball']), D.t.dt.year, (D.t - pd.Timedelta(days=200)).dt.year)   # temporada = año en que empieza
class M:
    __slots__ = ('s', 'n', 'd')
    def __init__(o): o.s = o.n = 0.; o.d = 0
H = defaultdict(M)
def lee(k, dia, vm, K):
    m = H.get(k)
    if m is None: return 0., 0.
    w = .5 ** ((dia - m.d) / vm); return m.s * w / (m.n * w + K), m.n * w
def pon(k, z, dia, vm):
    if z != z: return
    m = H[k]; w = .5 ** ((dia - m.d) / vm) if m.n else 1.; m.s = m.s * w + z; m.n = m.n * w + 1; m.d = dia
U = {}; V = defaultdict(int); F = []
C = 'liga dia h a ven neu arb ztn zsn to sp ph pa ov temp mar pts id'.split(); R = list(zip(*[D[c].tolist() for c in C])); i = 0; N = len(R)
while i < N:
    j = i
    while j < N and R[j][1] == R[i][1]: j += 1
    dia = R[i][1]
    for r in R[i:j]:
        L, _, h, a, ven, neu, arb, *_x = r; temp = r[14]; f = {}
        for s, q in (('h', h), ('a', a)):
            for nm, vm, K in (('c', 30, 5), ('l', 400, 15)):
                for z in ('T', 'S', 'O', 'D'): f[f'{s}_{z}{nm}'] = lee((L, z, nm, q), dia, vm, K)[0]
            u = U.get((L, q)); f[f'{s}_desc'] = min(dia - u['d'][-1], 15) if u else 15; f[f'{s}_7d'] = sum(dia - x <= 7 for x in u['d']) if u else 0
            f[f'{s}_uT'], f[f'{s}_uS'], f[f'{s}_uov'], f[f'{s}_umar'], f[f'{s}_racha'], f[f'{s}_nj'] = (u['T'], u['S'], u['ov'], u['mar'], u['ra'], u['nj'] if u['temp'] == temp else 0) if u else (0, 0, 0, 0, 0, 0)
            f[f'{s}_fuera'] = u['fu'] if u else 0
        for z in ('T', 'S'):
            f['ven_' + z], f['ven_n'] = lee((L, 'v' + z, ven, bool(neu)), dia, 900, 12); f['par_' + z] = lee((L, 'p' + z, *sorted((str(h), str(a)))), dia, 700, 3)[0]
            x = [lee((L, 'r' + z, q), dia, 900, 40) for q in arb] if isinstance(arb, (list, tuple)) and len(arb) else []
            f['arb_' + z] = sum(q[0] for q in x) if x else np.nan; f['arb_n'] = np.mean([q[1] for q in x]) if x else np.nan; f['lig7_' + z] = lee((L, 'g7' + z), dia, 5, 20)[0]; f['lig60_' + z] = lee((L, 'g60' + z), dia, 45, 60)[0]
        f['vistos'] = V[(L, temp, *sorted((str(h), str(a))))]; F.append(f)
    for r in R[i:j]:
        L, _, h, a, ven, neu, arb, zt, zs, to, sp, ph, pa, ov, temp, mar, pts, _id = r
        eh, ea = ((to - sp) / 2, (to + sp) / 2) if to == to and sp == sp else (np.nan, np.nan); sd = max(6., .1 * (to if to == to else 100))
        for s, q, of, de, zz in (('h', h, ph - eh, pa - ea, zs), ('a', a, pa - ea, ph - eh, -zs)):
            for nm, vm in (('c', 30), ('l', 400)):
                for z, v in (('T', zt), ('S', zz), ('O', of / sd), ('D', de / sd)): pon((L, z, nm, q), v, dia, vm)
            u = U.setdefault((L, q), dict(d=[], ra=0, nj=0, temp=temp, fu=0)); 
            if u['temp'] != temp: u.update(nj=0, ra=0, fu=0, temp=temp)
            g = mar > 0 if s == 'h' else mar < 0; u['d'] = (u['d'] + [dia])[-8:]; u['T'] = zt if zt == zt else 0; u['S'] = zz if zz == zz else 0; u['ov'] = int(ov); u['mar'] = mar if s == 'h' else -mar; u['ra'] = (max(u['ra'], 0) + 1 if g else min(u['ra'], 0) - 1); u['nj'] += 1; u['fu'] = 0 if s == 'h' and not neu else u['fu'] + 1
        for z, v in (('T', zt), ('S', zs)):
            pon((L, 'v' + z, ven, bool(neu)), v, dia, 900); pon((L, 'p' + z, *sorted((str(h), str(a)))), v if z == 'T' or str(h) < str(a) else -v, dia, 700)
            if isinstance(arb, (list, tuple)): [pon((L, 'r' + z, q), v, dia, 900) for q in arb]
            pon((L, 'g7' + z), v, dia, 5); pon((L, 'g60' + z), v, dia, 45)
        V[(L, temp, *sorted((str(h), str(a))))] += 1
    i = j
X = pd.DataFrame(F, index=D.index); X['par_S'] = np.where(D.h.astype(str) < D.a.astype(str), X.par_S, -X.par_S)
X['mes'] = D.t.dt.month; X['ds'] = D.t.dt.dayofweek; X['hora'] = D.t.dt.hour; X['neu'] = D.neu.astype(float); X['tipo'] = pd.to_numeric(D.tipo, errors='coerce'); X['linea'] = D.to; X['hcp'] = D.sp; X['ahcp'] = D.sp.abs()
X['dl'] = D.to - D.groupby(['liga', 'temp']).to.transform(lambda s: s.expanding().mean().shift()); X['mov'] = D.to - D.toap; X['sesgoq'] = 1 / D.qo - 1 / D.qu; X['sesgoh'] = 1 / D.qh - 1 / D.qa; X['nto'] = D.nto
ph = (1 / D.mh) / (1 / D.mh + 1 / D.ma); X['pml'] = np.log(ph / (1 - ph)); X['descd'] = X.h_desc - X.a_desc
X.columns = ['x_' + c for c in X.columns]; D = pd.concat([D.drop(columns=['arb']), X], axis=1); D.to_pickle(sys.argv[2]); print(D.shape, len(X.columns), 'rasgos'); print(D.groupby('liga').temp.agg(['min', 'max', 'size']))
print('control de signo: correlación zs con hcp', round(D.zsn.corr(D.x_hcp), 3), '| media zs/zt por liga', D.groupby('liga')[['zs', 'zt']].mean().round(2).to_dict('index'))
