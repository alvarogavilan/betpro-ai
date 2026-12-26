"""Francia y reuniones PMU, liso con cajón: sesgo del cajón descubierto el mismo día, memoria y ritmo de jinetes/entrenadores.
Precio = dividendo real del ganador; A/E = ganados / esperados según la cuota final sin retención. Uso: python pmu_dia.py <pmu_galope.parquet> [--ciego]"""
import sys, numpy as np, pandas as pd
D = pd.read_parquet(sys.argv[1]); CIEGO = '--ciego' in sys.argv; T1, T2 = '2018-09-04', '2022-09-19'
D['fecha'] = D.fecha.astype(str).str[:10]; D = D[(D.disc == 'Plat') & (D.cuota > 1)].copy()
if not CIEGO: D = D[D.fecha < T2]
D['h'] = pd.to_numeric(D.hora.str[:2], errors='coerce') * 60 + pd.to_numeric(D.hora.str[3:5], errors='coerce')
D = D.sort_values(['fecha', 'mid', 'h', 'rid', 'num']).reset_index(drop=True); g = D.groupby('rid')
D['n'] = g.num.transform('size'); D['w'] = D['div'] > 0
D['nw'] = D.groupby('rid').w.transform('sum'); D['s'] = (1 / D.cuota).groupby(D.rid).transform('sum')
D = D[(D.nw == 1) & (D.n >= 6) & D.s.between(1.0, 1.6)].reset_index(drop=True)
D['p'] = 1 / D.cuota / D.s; D['r'] = np.where(D.w, D['div'], 0) - 1
D['fase'] = np.select([D.fecha < T1, D.fecha < T2], ['ENTRENO', 'ELEGIR'], 'CIEGO'); D['mk'] = pd.factorize(D.rid)[0]; D['dia'] = (pd.to_datetime(D.fecha) - pd.Timestamp('2010-01-01')).dt.days
print('carreras', D.mk.max() + 1, 'participantes', len(D), 'retención media', round(1 - 1 / D.drop_duplicates('mk').s.mean(), 3), 'ROI a todo', round(D.r.mean() * 100, 1), 'cuota=dividendo?', round((D[D.w]['div'] / D[D.w].cuota).median(), 3))
# rendimiento denso: puesto → puntuación, descontando la cuota con recta por fase ENTRENO
po = D.puesto.where(D.puesto > 0); mx = po.groupby(D.mk).transform('max'); po = po.fillna((mx + D.n) / 2 + .5); rk = po.groupby(D.mk).rank(); D['sc'] = 1 - 2 * (rk - .5) / D.n
t = D.fase.eq('ENTRENO').values; lp = np.log(D.p); lp = lp - lp.groupby(D.mk).transform('mean'); b = np.polyfit(lp[t], D.sc[t], 3); D['e'] = D.sc - np.polyval(b, lp); D['lp'] = lp
# FUGA: el jinete falta casi solo en caballos no clasificados (A/E 0,32). Se rellena con su jinete anterior y si no, con uno neutro.
D['jinete'] = D.jinete.fillna(D.groupby('caballo').jinete.ffill().groupby(D.caballo).shift(1))
def z01(c): q = D[c].groupby(D.mk); x = (q.rank() - .5) / q.transform('count') * 2 - 1; return x.where(q.transform('count') >= .8 * D.n).fillna(0).values
xc = z01('cajon'); xp = z01('peso'); C = D.drop_duplicates('mk')[['mk', 'mid', 'h', 'dist']]; nm = len(C); k = D.mk.values
recta = pd.cut(D.dist, [0, 1250, 1700, 2150, 9999], labels=False).astype(str)
def previas(num, den, mismo=None):
    num = np.asarray(num); den = np.asarray(den); A = np.zeros(nm); B = np.zeros(nm); K = np.zeros(nm); gr = C.mid.astype(str) + ('' if mismo is None else '|' + mismo)
    for _, q in C.groupby(gr, sort=False):
        i = q.mk.values; t = q.h.values; a = np.r_[0, np.cumsum(num[i])]; b = np.r_[0, np.cumsum(den[i])]; j = np.minimum(np.searchsorted(t, t - 25, side='right'), np.arange(len(t))); A[i] = a[j]; B[i] = b[j]; K[i] = j
    return A, B, K
def memoria(cl, x, kk, y=None):
    y = D.e.values if y is None else y
    q = pd.DataFrame({'c': pd.factorize(cl)[0], 'd': D.dia.values, 'a': y * x, 'b': x * x}); t = q.groupby(['c', 'd'], as_index=False)[['a', 'b']].sum(); g = t.groupby('c'); t['A'] = g.a.cumsum() - t.a; t['B'] = g.b.cumsum() - t.b
    r = q[['c', 'd']].merge(t[['c', 'd', 'A', 'B']], on=['c', 'd'], how='left'); return (r.A / (r.B + kk)).values, r.B.values
def est(m, c):
    q = D[m]; 
    if len(q) < 30: return (len(q), np.nan, np.nan, np.nan, np.nan)
    ae = q.w.sum() / q.p.sum(); zae = (q.w.sum() - q.p.sum()) / np.sqrt((q.p * (1 - q.p)).sum()); return (len(q), q.r.mean() * 100, q.r.mean() / (q.r.std() / np.sqrt(len(q))), ae, zae)
V = []
def senal(nom, s, m0=None):
    s = np.asarray(s, float); m = np.isfinite(s) & (s != 0) & (D.cuota.values <= 40)
    if m0 is not None: m &= np.asarray(m0, bool)
    for f in ['ENTRENO', 'ELEGIR'] + ['CIEGO'] * CIEGO:
        q = m & (D.fase.values == f); y = (D.w - D.p).values[q]; print(f'{nom:<44} {f[:3]} n {q.sum():>7} corr con llegada {np.corrcoef(s[q], D.e.values[q])[0,1]:+.4f} (z {np.corrcoef(s[q], D.e.values[q])[0,1]*np.sqrt(q.sum()):+.1f}) corr con ganar−p {np.corrcoef(s[q], y)[0,1]*np.sqrt(q.sum()):+.1f}z', end=' | ')
        for u in (.02, .05, .10):
            a = np.quantile(s[m & t], 1 - u); n, roi, zz, ae, zae = est(q & (s >= a), 0); V.append((nom, u, f, n, roi, zz, ae)); print(f'top {u:.0%}: n {n} ROI {roi:+.0f}% A/E {ae:.2f} (z {zae:+.1f})', end=' ; ')
        print()
