"""Rasgos previos a la salida para el galope ANZ (ver PROTOCOLO.md). NO calcula ninguna ganancia.
Uso: python rasgos.py <dir parquet> <ct.pkl tiempo> <salida.parquet>"""
import sys, numpy as np, pandas as pd
sys.path.insert(0, __file__.rsplit('/', 2)[0] + '/carreras_fondo')
from base import *
D, CT, O = sys.argv[1:4]
X = cargar(D, 'Thoroughbreds', ciego=True)
X = X.drop(columns=[c for c in X if c in ('SELECTION_NAME', 'WIN_MARKET_NAME', 'PLACE_MARKET_ID', 'PLACE_RESULT', 'WIN_RESULT', 'WIN_LAST_PRICE_TAKEN')])
X = X.sort_values(['fecha', 'prog', 'mk', 'tab']).reset_index(drop=True)
X['pl'] = X.pl.fillna(False).astype(bool); X['w'] = X.w.fillna(False).astype(bool)
X['dia'] = (X.fecha - pd.Timestamp('2019-12-31')).dt.days
lp = np.log(X.bsp)
X['lp'] = lp - lp.groupby(X.mk).transform('mean')            # favoritismo dentro de la carrera (negativo = favorito)
# rendimiento observado (solo se usa hacia delante)
ppl = np.minimum(X.p * X.n.clip(upper=99) * 0 + 1 - (1 - X.p) ** np.where(X.n >= 8, 2.6, 1.8), .98)
X['ppl'] = ppl; X['y1'] = X.w.astype(float) - X.p; X['y2'] = X.y1 + .5 * (X.pl.astype(float) - X.ppl)
X['baja'] = np.where(X.imin > 1, np.log(X.imin / X.bsp).clip(-6, 0), np.nan)
X['sube'] = np.where(X.imax > 1, np.log(X.imax / X.bsp).clip(0, 6), np.nan)
# estilo por carrera: perdedor que bajó mucho = fue delante; colocado que subió mucho = vino de atrás
b = pd.cut(X.bsp, [1, 1.5, 2, 2.5, 3, 4, 5, 6.5, 8, 10, 12, 15, 20, 27, 35, 47, 60, 85, 120, 200, 2000], labels=False); t = X.fase.eq('ENTRENO')
def tip(s):  # descuenta la banda de precio con constantes de ENTRENO
    g = s[t].groupby(b[t]).agg(['mean', 'std']); return (s - b.map(g['mean'])) / b.map(g['std'])
wap = np.log(X.WIN_INPLAY_WEIGHTED_AVERAGE_PRICE_TAKEN.where(X.WIN_INPLAY_WEIGHTED_AVERAGE_PRICE_TAKEN > 1) / X.bsp)
rv = np.log1p(X.ivol) - np.log1p(X.vol); rv = rv - rv.groupby(X.mk).transform('mean')
X['e_col'] = tip((-X.sube).where(X.pl))  # colocado que se encareció = vino de atrás
X['est1'] = pd.concat([tip((-X.baja).where(~X.pl)), tip((-wap).where(~X.pl)), tip((-wap).where(X.pl)), X.e_col, tip(rv)], axis=1).mean(axis=1)
# historial del caballo (solo carreras de días anteriores)
g = X.groupby('sel', sort=False)
for k in range(1, 7): X[f'_e{k}'] = g.est1.shift(k)
E = X[[f'_e{k}' for k in range(1, 7)]].values; n = np.isfinite(E).sum(1); X['estilo'] = np.where(n >= 2, np.nansum(E, 1) / (n + 1.5), np.nan); X = X.drop(columns=[f'_e{k}' for k in range(1, 7)])
g = X.groupby('sel', sort=False)
X['ncar'] = g.cumcount(); X['descanso'] = X.dia - g.dia.shift(1); X['ddist'] = np.log(X.dist / g.dist.shift(1)); X['ddist'] = X.ddist.where(np.isfinite(X.ddist)); X['est_ant'] = g.est.shift(1)
X['expis'] = X.groupby(['sel', 'pista'], sort=False).cumcount()
for a, c in (('m_cab', ['sel']), ('m_cabpis', ['sel', 'pista'])):
    q = X.groupby(c, sort=False); X[a + '_s'] = q.y2.cumsum() - X.y2; X[a + '_n'] = q.cumcount()
X['bd'] = pd.cut(X.dist, [0, 1050, 1250, 1450, 1700, 2100, 9999], labels=False); q = X.groupby(['sel', 'bd'], sort=False); X['m_cabdis_s'] = q.y2.cumsum() - X.y2; X['m_cabdis_n'] = q.cumcount()
# tiempo
W = pd.read_pickle(CT); C = X.drop_duplicates('mk')[['mk', 'pista', 'est', 'fecha', 'prog']]; R = np.full((len(C), 7), np.nan)
ini = X.groupby('jor').prog.min(); jini = X.drop_duplicates('mk').jor.map(ini).values
uno = pd.Timedelta(days=1)
for i, (mk, pi, es, f, s) in enumerate(C.itertuples(index=False)):
    v = W.get(('NZ' if es in ('NZ', 'NZL') else 'AU') + f'|{es}|{pi}')
    if not v or not v['geo'] or not np.isfinite(s): continue
    d = [v['dias'].get((f - j * uno).strftime('%Y-%m-%d')) for j in (1, 0)]
    if None in d: continue
    h = int(s // 3600); ll = np.array(d[0][0] + d[1][0], float); i0 = 24 + int(jini[i] // 3600); z = d[1]
    if z[1][h] is None: continue
    R[i] = np.nansum(ll[h:24 + h]), np.nansum(ll[i0:24 + h]), np.nansum(ll[max(0, i0 - 24):i0]), z[1][h], z[2][h], z[3][h] if z[3][h] is not None else np.nan, h
T = pd.DataFrame(R, columns=['ll24', 'lldur', 'llantes', 'vien', 'dirv', 'temp', 'hora']); T['mk'] = C.mk.values
X = X.merge(T, on='mk', how='left'); print('con tiempo', X.vien.notna().mean())
q = X.assign(yy=X.y2.where(X.ll24 >= 5), nn=(X.ll24 >= 5)).groupby('sel', sort=False)
X['m_moj_s'] = (q.yy.cumsum().where(X.ll24 >= 5)).groupby(X.sel).ffill().groupby(X.sel).shift(1); X['m_moj_n'] = q.nn.cumsum() - (X.ll24 >= 5)
X['retraso'] = (X.real - X.prog) / 60
print(X[['estilo', 'descanso', 'ddist', 'll24', 'dirv', 'retraso']].describe().round(2).to_string())
# validación física del estilo: ¿predice el estilo en la carrera siguiente? (no toca ganancias)
t = X.fase.eq('ENTRENO') & X.estilo.notna() & X.est1.notna(); print('correlación estilo previo -> estilo de la carrera', np.corrcoef(X.estilo[t], X.est1[t])[0, 1], int(t.sum()))
t &= X.pl; print(' solo colocados: previo -> subida en directo', np.corrcoef(X.estilo[t], X.e_col[t])[0, 1])
X.to_parquet(O)
