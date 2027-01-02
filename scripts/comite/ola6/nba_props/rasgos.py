"""Tabla jugador-partido con TODO calculado solo con partidos anteriores + ausencias (reales para ajustar; parte oficial ≤T−35 min para examinar).
Uso: rasgos.py → datos/F.parquet.  Titular: el quinteto se publica ~30 min antes de la hora prevista; los precios se miran a T−10."""
import warnings, numpy as np, pandas as pd, numba as nb
warnings.filterwarnings('ignore')
N = '/tmp/claude-0/s/121186258727/scratchpad/nba'; D2 = '/home/user/ag_datos/ola2_disciplina_basket'
ST = ['pts', 'reb', 'ast', 'tpm', 'stl', 'blk']
A = pd.read_parquet(D2 + '/nba.parquet', columns='id ses tipo f j eq riv loc tit pos min pts reb ast tpm fga fta stl blk tov pf sp to_c'.split())
g = pd.read_parquet(N + '/g.parquet').drop_duplicates('id'); gi = g.set_index('id')
s = A.id.map(gi.sp); zz = s.where(A['loc'] == 1, -s); print('signo sp', np.corrcoef(A.sp[A.sp.notna() & zz.notna()], zz[A.sp.notna() & zz.notna()])[0, 1]); A['sp'] = A.sp.fillna(zz); A['to_c'] = A.to_c.fillna(A.id.map(gi.ou))
A['g'] = A.pos.map(lambda p: 2 if p == 'C' else 1 if p in ('PF', 'SF', 'F') else 0).astype('int8'); A['tit'] = A.tit.fillna(False).astype('int8')
A['dd'] = ((A[['pts', 'reb', 'ast', 'stl', 'blk']] >= 10).sum(axis=1) >= 2).astype('int8')
A = A.sort_values(['f', 'id', 'eq', 'j']).reset_index(drop=True); A['dia'] = (A.f - pd.Timestamp('2009-01-01')).dt.days
# ---- equipo-partido: orden, ritmo, minutos
T = A.groupby(['id', 'eq', 'riv', 'f', 'dia', 'ses'])[['min', 'pts', 'fga', 'fta', 'tov']].sum().reset_index().sort_values(['dia', 'id']); T['pos_'] = (T.fga + .44 * T.fta + T.tov) * 240 / T['min'].clip(lower=200)
T['ng'] = T.groupby(['eq', 'ses']).cumcount(); T['ord'] = T.groupby('eq').cumcount(); T['ritmo'] = T.groupby('eq').pos_.transform(lambda x: x.shift(1).ewm(halflife=15, min_periods=3).mean())
lg = T.groupby('dia').pos_.mean().shift(1).ewm(halflife=40, min_periods=2).mean(); T['ritmo'] /= T.dia.map(lg)
T['des_eq'] = (T.dia - T.groupby('eq').dia.shift(1)).clip(upper=10)
A = A.merge(T[['id', 'eq', 'ng', 'ord', 'ritmo', 'des_eq']], on=['id', 'eq'], how='left').merge(T[['id', 'eq', 'ritmo', 'des_eq']].rename(columns=dict(eq='riv', ritmo='ritmo_r', des_eq='des_r')), on=['id', 'riv'], how='left')
A = A.sort_values(['j', 'dia', 'id']).reset_index(drop=True); A['ix'] = np.arange(len(A))


@nb.njit
def ew(j, x, h):
    """media exponencial de los valores ANTERIORES (por jugador) y nº efectivo"""
    d = .5 ** (1 / h); n = len(j); o = np.full(n, np.nan); w = np.zeros(n); a = 0.; b = 0.
    for i in range(n):
        if i and j[i] != j[i - 1]: a = 0.; b = 0.
        if b > 0: o[i] = a / b
        w[i] = b; a = a * d + x[i]; b = b * d + 1
    return o, w


J = A.j.values; C = ['min'] + ST + ['fga', 'fta', 'tov', 'pf']
for c in C:
    x = A[c].fillna(0).values.astype(float)
    for h, k in ((4, 'c'), (12, 'm'), (45, 'l')): A[f'{c}_{k}'], w = ew(J, x, h); A['n_' + k] = w
gj = A.groupby('j'); A['nj'] = gj.cumcount(); A['tit_l'], _ = ew(J, A.tit.values.astype(float), 6.); A['tit_1'] = gj.tit.shift(1); A['tit_10'] = A.groupby('j').tit.transform(lambda x: x.shift(1).rolling(10, min_periods=3).mean())
A['min_1'] = gj['min'].shift(1); A['min_2'] = gj['min'].shift(2); A['dd_l'], _ = ew(J, A.dd.values.astype(float), 30.)
A['min_sd'] = np.sqrt((ew(J, A['min'].values.astype(float) ** 2, 12.)[0] - A.min_m ** 2).clip(lower=0))
# media de minutos cuando fue titular / suplente (encogida luego por el modelo)
for v, k in ((1, 'minT'), (0, 'minS')):
    m = (A.tit == v).values.astype(float); a_, w = ew(J, m * A['min'].values, 20.); b_, _ = ew(J, m, 20.); A[k] = np.where(b_ > 0, a_ / np.maximum(b_, 1e-9), np.nan); A['n_' + k] = b_ * w
A['desc'] = (A.dia - gj.dia.shift(1)).clip(upper=60); A['ult4'] = (gj.dia.shift(2) >= A.dia - 4).astype(int) + (gj.dia.shift(1) >= A.dia - 4).astype(int); A['salta'] = (A.ord - gj.ord.shift(1) - 1).where(gj['eq'].shift(1) == A['eq'])   # partidos del equipo que se ha perdido
A['eq_ult'] = gj['eq'].shift(1); ch = (A['eq'] != A.eq_ult) & A.eq_ult.notna(); A['tr'] = ch.groupby(A.j).cumsum(); A['n_eq'] = A.groupby(['j', 'tr']).cumcount(); A['ses_ult'] = gj.ses.shift(1); A['traspaso'] = ((A.tr > 0) & (A.groupby(['j', 'tr']).ses.transform('first') == A.groupby(['j', 'tr']).ses_ult.transform('first')) & (A.groupby(['j', 'tr']).ses.transform('first') == A.ses)).astype(int)
# ---- tasas por minuto encogidas hacia la media de su puesto y rol (solo días anteriores)
A['rol'] = A.g * 2 + (A.tit_l.fillna(0) >= .5)
P0 = A.groupby(['dia', 'rol'])[ST + ['min']].sum().reset_index().sort_values('dia')
for c in ST + ['min']: P0['p_' + c] = P0.groupby('rol')[c].transform(lambda x: x.shift(1).ewm(halflife=60, min_periods=2).mean())
A = A.merge(P0[['dia', 'rol'] + ['p_' + c for c in ST + ['min']]], on=['dia', 'rol'], how='left').sort_values('ix').reset_index(drop=True)
K = dict(pts=90, reb=110, ast=110, tpm=200, stl=450, blk=300)
for c in ST:
    p = A['p_' + c] / A.p_min
    for k, f in (('m', 1.), ('l', 1.)): M = A['min_' + k].fillna(0) * A['n_' + k]; A[f'r_{c}_{k}'] = (A[f'{c}_{k}'].fillna(0) * A['n_' + k] + K[c] * p) / (M + K[c])
    A['b_' + c] = (.35 * A[f'r_{c}_m'] + .65 * A[f'r_{c}_l'])              # tasa base
# ---- defensa del rival por puesto: lo concedido contra lo esperado
A['min_b'] = .5 * A.min_c.fillna(14) + .5 * A.min_m.fillna(14)
for c in ST: A['x_' + c] = A['b_' + c] * A['min']
Q = A.groupby(['riv', 'dia', 'id', 'g'])[ST + ['x_' + c for c in ST]].sum().reset_index().sort_values(['riv', 'g', 'dia'])
for c in ST:
    a_ = Q.groupby(['riv', 'g'])[c].transform(lambda x: x.shift(1).ewm(halflife=20, adjust=True).mean()); b_ = Q.groupby(['riv', 'g'])['x_' + c].transform(lambda x: x.shift(1).ewm(halflife=20, adjust=True).mean()); n_ = Q.groupby(['riv', 'g']).cumcount().clip(upper=29); k = 10
    Q['d_' + c] = (a_ * n_ + b_ * k) / (b_ * (n_ + k)).clip(lower=1e-6); Q.loc[n_ < 3, 'd_' + c] = 1.
A = A.merge(Q[['riv', 'id', 'g'] + ['d_' + c for c in ST]], on=['riv', 'id', 'g'], how='left').sort_values('ix').reset_index(drop=True)
# ---- ausencias. Plantilla viva: último partido con ese equipo hace ≤45 días de la misma temporada y ≥12 min de media
V = A[['j', 'eq', 'ses', 'dia', 'ord', 'g']].copy(); V['min'] = ew(J, A['min'].values.astype(float), 12.)[0]
d = .5 ** (1 / 12)
def tras(c):                                                            # media INCLUYENDO el partido de la fila (para usar en los siguientes)
    a_ = A[c + '_m'].fillna(0) * A.n_m * d + A[c].fillna(0); return a_ / (A.n_m * d + 1)
for c in ('min', 'pts', 'reb', 'ast', 'fga'): V['l_' + c] = tras(c)
V['sig'] = V.groupby('j').dia.shift(-1).fillna(10 ** 6); V['nj'] = A.nj; V['id_'] = A.id
TT = T[['id', 'eq', 'ses', 'dia', 'ord']]; V = V[(V.l_min >= 12) & (V.nj >= 2)]
R = []
for e, t in TT.groupby('eq'):
    v = V[V['eq'] == e]; a, b = v.dia.values, v.sig.values; td = t.dia.values                 # fila v vigente para partidos del equipo en (dia, sig]
    i0 = np.searchsorted(td, a, 'right'); i1 = np.searchsorted(td, np.minimum(b, a + 45), 'right'); n = np.maximum(i1 - i0, 0); r = np.repeat(np.arange(len(v)), n); q = np.concatenate([np.arange(x, y) for x, y in zip(i0, i1) if y > x]) if n.sum() else np.array([], int)
    k = v.iloc[r][['j', 'g', 'ses', 'dia', 'ord', 'sig', 'l_min', 'l_pts', 'l_reb', 'l_ast', 'l_fga']].reset_index(drop=True); z = t.iloc[q].reset_index(drop=True); k['id'], k['eq'], k['dia_t'], k['falta_n'], k['s2'] = z.id, z['eq'], z.dia, z.ord - k.ord, z.ses; R.append(k[k.s2 == k.ses])
R = pd.concat(R, ignore_index=True); R['real'] = (R.sig > R.dia_t).astype('int8'); print('plantilla', len(R), 'ausencia real', R.real.mean().round(3))
B = pd.read_parquet(N + '/bp.parquet')[['id', 'j', 'est']]; con = set(B.id); R = R.merge(B, on=['id', 'j'], how='left')
box = pd.read_parquet(N + '/j.parquet', columns=['id', 'j']).assign(box=1).drop_duplicates(); R = R.merge(box, on=['id', 'j'], how='left')
# para precios: «Out/Doubtful» en el parte, o inactivo (no listado) que ya faltó al partido anterior
R['parte'] = (R.est.isin(['Out', 'Doubtful']) | (R.box.isna() & (R.falta_n >= 2))).astype('int8'); k = R.id.isin(con); print('con parte: ausencia real', R[k].groupby('parte').real.agg(['size', 'mean']))
R['aus'] = np.where(k, R.parte, R.real); R.to_parquet('datos/plantilla.parquet')
A['con_parte'] = A.id.isin(con).astype('int8'); A = A.merge(B.rename(columns=dict(est='est')), on=['id', 'j'], how='left').sort_values('ix').reset_index(drop=True)


def vacantes(col, suf):
    Z = R[R[col] == 1]; G0 = Z.groupby(['id', 'eq'])[['l_min', 'l_pts', 'l_reb', 'l_ast']].sum(); G0.columns = ['v_min', 'v_pts', 'v_reb', 'v_ast']; G1 = Z.groupby(['id', 'eq', 'g']).agg(vg_min=('l_min', 'sum'), vg_reb=('l_reb', 'sum')); S = Z.sort_values('l_pts').groupby(['id', 'eq']).tail(1).set_index(['id', 'eq'])[['l_pts', 'falta_n']]; S.columns = ['e_pts', 'e_n']
    x = A[['ix', 'id', 'eq', 'g']].merge(G0.reset_index(), on=['id', 'eq'], how='left').merge(G1.reset_index(), on=['id', 'eq', 'g'], how='left').merge(S.reset_index(), on=['id', 'eq'], how='left').sort_values('ix')
    return x[['v_min', 'v_pts', 'v_reb', 'v_ast', 'vg_min', 'vg_reb', 'e_pts', 'e_n']].fillna(0).reset_index(drop=True)


W = vacantes('real', ''); X = vacantes('aus', '')
for c in X: A[c] = X[c]
for c in ('v_min', 'v_pts', 'v_reb', 'v_ast', 'vg_min', 'vg_reb'): A['d' + c] = X[c] - ew(J, X[c].values.astype(float), 12.)[0]     # vacante de hoy menos la que ya recoge su media
# ---- con/sin CADA compañero: residuo de minutos y de cada estadística cuando ese compañero faltó (mismo equipo), encogido
for c in ['min'] + ST: A['res_' + c] = (A['min'] - A.min_m) if c == 'min' else (A[c].fillna(0) - A[f'{c}_m'])
A[['res_' + c for c in ['min'] + ST]] = A[['res_' + c for c in ['min'] + ST]].fillna(0)
H = R[(R.l_min >= 18) & ((R.real == 1) | (R.aus == 1))][['id', 'eq', 'j', 'real', 'aus', 'l_min']].rename(columns=dict(j='mate'))
E = A[['ix', 'id', 'eq', 'j', 'dia'] + ['res_' + c for c in ['min'] + ST]].merge(H, on=['id', 'eq']); E = E[E.j != E.mate].sort_values(['j', 'eq', 'mate', 'dia']).reset_index(drop=True); print('pares con/sin', len(E))
key = (E.j.astype(str) + '_' + E['eq'].astype(str) + '_' + E.mate.astype(str)).factorize()[0]; r_ = E.real.values.astype(float)


@nb.njit
def acum(k, r, x):
    n = len(k); o = np.zeros(n); m = np.zeros(n); a = 0.; b = 0.
    for i in range(n):
        if i and k[i] != k[i - 1]: a = 0.; b = 0.
        o[i] = a; m[i] = b
        if r[i] > 0: a = a * .97 + x[i]; b = b * .97 + 1
    return o, m


U = {}
for c in ['min'] + ST:
    o, m = acum(key, r_, E['res_' + c].values); E['w_' + c] = np.where(E.aus == 1, o / (m + (6 if c == 'min' else 10)), 0.); E['w_n'] = np.where(E.aus == 1, m, 0)
W = E.groupby('ix')[['w_' + c for c in ['min'] + ST] + ['w_n']].sum(); A = A.merge(W, left_on='ix', right_index=True, how='left'); A[W.columns] = A[W.columns].fillna(0)
# ---- marcador implícito
A['impl'] = A.to_c / 2 - A.sp / 2; A['impl_r'] = A.to_c / 2 + A.sp / 2; A['absp'] = A.sp.abs(); A['pfr'] = (A.pf_l.fillna(2) * A.n_l + 2.2 * 5) / (A.min_l.fillna(20) * A.n_l + 21 * 5) * 36
A = A.drop(columns=[c for c in A if c.startswith(('x_', 'res_'))] + ['pos', 'ses_ult', 'tr']); f = A.select_dtypes('float64').columns; A[f] = A[f].astype('float32')
A.to_parquet('datos/F.parquet'); print(A.shape); print(A[A.ses >= 2026][['min', 'min_b', 'v_min', 'dv_min', 'w_min', 'w_pts', 'd_pts', 'impl', 'n_eq', 'traspaso']].describe().round(2).to_string()); print(A.groupby('ses').sp.apply(lambda x: x.notna().mean()).tail(4))
