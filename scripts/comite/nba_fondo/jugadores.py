"""Tabla jugador-partido con historia ANTERIOR al partido + bajas (parte oficial hasta T−35 min) + modelo de proyección por umbral.
El modelo se ajusta solo con 2023-24 y 2024-25 (sin precios). Uso: python3 jugadores.py <dir> → jf.parquet, proy.pkl"""
import pickle, re, sys, unicodedata
import lightgbm as lgb, numpy as np, pandas as pd
STATS = ['pts', 'reb', 'ast', 'tpm', 'stl', 'blk']


def norm(x):
    x = unicodedata.normalize('NFKD', str(x)).encode('ascii', 'ignore').decode().lower(); x = re.sub(r"[.'’`]", '', x).replace('-', ' ')
    return re.sub(r'\s+', ' ', re.sub(r'\b(jr|sr|ii|iii|iv|v)\b', '', x)).strip()


def tabla(S):
    G = pd.read_parquet(S + '/g.parquet'); G = G[G.tipo.isin([2, 3, 5])].drop_duplicates('id')
    b = pd.read_parquet(S + '/base/base.parquet'); b['id'] = b.id.astype(int); G = G.merge(b.drop_duplicates('id')[['id', 'sp_c', 'to_c', 'sp_o', 'to_o']], on='id', how='left')
    J = pd.read_parquet(S + '/j.parquet').merge(G[['id', 't', 'fecha', 'ses', 'tipo', 'hid', 'aid', 'sp_c', 'to_c', 'notas']], on='id'); J = J.sort_values(['t', 'id']).reset_index(drop=True)
    J['juega'] = J['min'].fillna(0) > 0; J['nn'] = J.n.map(norm); J['f'] = pd.to_datetime(J.fecha); J['loc'] = (J.eq == J.hid).astype(int); J['riv'] = np.where(J['loc'] == 1, J.aid, J.hid)
    J['sp'] = np.where(J['loc'] == 1, J.sp_c, -J.sp_c)
    A = J[J.juega].copy(); g = A.groupby('j')
    A['f_ult'] = g.f.shift(1); A['eq_ult'] = g.eq.shift(1)
    for c in ['min'] + STATS + ['fga', 'tpa', 'fta', 'pf']:
        A['e_' + c] = g[c].transform(lambda x: x.shift(1).ewm(halflife=12, min_periods=3).mean()); A['u_' + c] = g[c].transform(lambda x: x.shift(1).rolling(5, min_periods=3).mean())
    A['tit_r'] = g.tit.transform(lambda x: x.shift(1).rolling(10, min_periods=3).mean()); A['nj'] = g.cumcount()
    cols = [c for c in A if c[:2] in ('e_', 'u_')] + ['tit_r', 'nj', 'f_ult', 'eq_ult']; J = J.join(A[cols])
    # quien no juega arrastra su última media (para saber cuánto falta)
    J[cols] = J[cols].where(J.juega); L = J.groupby('j')[['e_min', 'e_pts', 'e_ast', 'e_reb']].ffill(); J['l_min'], J['l_pts'], J['l_ast'], J['l_reb'] = L.e_min, L.e_pts, L.e_ast, L.e_reb
    J['ult_j'] = J.groupby('j').f.transform(lambda x: x.where(J.loc[x.index, 'juega']).ffill().shift(1))
    J['desc'] = (J.f - J.f_ult).dt.days.clip(upper=60)
    # lo que concede el rival (media previa de la suma del rival, relativa a la liga)
    T = J[J.juega].groupby(['id', 'riv', 'f'])[STATS].sum().reset_index().sort_values('f')
    for c in STATS: m = T.groupby('riv')[c].transform(lambda x: x.shift(1).ewm(halflife=15, min_periods=5).mean()); T['r_' + c] = m / T[c].shift(1).rolling(300, min_periods=50).mean()
    J = J.merge(T[['id', 'riv'] + ['r_' + c for c in STATS]], on=['id', 'riv'], how='left')
    return G, J


def plantilla(G, J, dias=45):
    """para cada partido y equipo: jugadores cuyo último partido (≤45 días) fue con ese equipo, con sus medias hasta entonces. ESPN no lista a los inactivos."""
    A = J[J.juega].sort_values(['t', 'id']).copy(); g = A.groupby('j')
    for c in ('min', 'pts', 'ast', 'reb'): A['l_' + c] = g[c].transform(lambda x: x.ewm(halflife=12, min_periods=3).mean())
    por = {i: d for i, d in A[['id', 'j', 'nn', 'eq', 'f', 'l_min', 'l_pts', 'l_ast', 'l_reb']].groupby('id')}; ult, out = {}, []
    for i, h, a, t in G.sort_values('t')[['id', 'hid', 'aid', 't']].itertuples(index=False):
        f = pd.Timestamp(t).tz_convert('America/New_York').tz_localize(None).normalize()
        for j, u in ult.items():
            if u.eq in (h, a) and (f - u.f).days <= dias: out.append((i, u.eq, j, u.nn, u.l_min, u.l_pts, u.l_ast, u.l_reb, (f - u.f).days))
        if i in por:
            for u in por[i].itertuples(): ult[u.j] = u
    return pd.DataFrame(out, columns='id eq j nn l_min l_pts l_ast l_reb d_ult'.split())


def bajas_reales(J, R):
    """para entrenar: compañeros con ≥15 min de media que no juegan y no es decisión del entrenador"""
    ju = J[J.juega][['id', 'j']].assign(s=1); co = J[J.r.fillna('').str.contains('COACH')][['id', 'j']].assign(co=1)
    b = R[R.l_min >= 15].merge(ju, on=['id', 'j'], how='left').merge(co, on=['id', 'j'], how='left'); return b[b.s.isna() & b.co.isna()]


def bajas_parte(S, G, R, antes=35):
    """estado de cada jugador en el último parte publicado ≥`antes` min antes de la hora prevista"""
    L = pd.read_parquet(S + '/les.parquet'); L['nn'] = (L.nom + ' ' + L.ape).map(norm); L['fecha'] = pd.to_datetime(L.fg, format='%m/%d/%Y').dt.strftime('%Y-%m-%d'); L['ts'] = L.ts.dt.tz_convert('UTC').astype('datetime64[ns, UTC]')
    C = pd.read_parquet(S + '/lesc.parquet'); C['ts'] = C.ts.dt.tz_convert('UTC').astype('datetime64[ns, UTC]'); C = C[['ts']].drop_duplicates().sort_values('ts')
    lim = G[['id', 't', 'fecha']].copy(); lim['lim'] = (lim.t - pd.Timedelta(antes, 'min')).astype('datetime64[ns, UTC]'); lim = pd.merge_asof(lim.sort_values('lim'), C.assign(par=C.ts), left_on='lim', right_on='ts')
    lim = lim[(lim.lim - lim.par) <= pd.Timedelta(3, 'h')]; X = R.merge(lim[['id', 'fecha', 'par']], on='id').merge(L[['nn', 'fecha', 'ts', 'est']], left_on=['nn', 'fecha', 'par'], right_on=['nn', 'fecha', 'ts'])
    return X.drop_duplicates(['id', 'j']), set(lim.id)


def con_bajas(J, B):
    s = B.groupby(['id', 'eq'])[['l_min', 'l_pts', 'l_ast', 'l_reb']].sum().rename(columns=lambda c: 'b' + c[1:]).reset_index(); mx = B.groupby(['id', 'eq']).l_pts.max().rename('b_max').reset_index()
    J = J.merge(s, on=['id', 'eq'], how='left').merge(mx, on=['id', 'eq'], how='left'); c = ['b_min', 'b_pts', 'b_ast', 'b_reb', 'b_max']; J[c] = J[c].fillna(0); return J


FX = lambda c: ['e_min', 'u_min', 'e_' + c, 'u_' + c, 'e_fga', 'e_fta', 'e_tpa', 'tit_r', 'nj', 'desc', 'loc', 'sp', 'to_c', 'r_' + c, 'b_min', 'b_pts', 'b_ast', 'b_reb', 'b_max', 'mu', 'x', 'z']


def filas(D, c, x):
    D = D.copy(); D['mu'] = .6 * D['e_' + c] + .4 * D['u_' + c]; D['x'] = x; D['z'] = (x - D.mu) / np.sqrt(D.mu.clip(lower=.3)); return D[FX(c)]


if __name__ == '__main__':
    S = sys.argv[1]; G, J = tabla(S); R0 = plantilla(G, J); R0.to_parquet(S + '/rs.parquet'); real = con_bajas(J, bajas_reales(J, R0)); rng = np.random.default_rng(0); MOD = {}
    tr = real[real.juega & real.ses.isin([2024, 2025]) & real.e_min.notna() & real.sp.notna() & (real.e_min >= 10)]
    te = real[real.juega & (real.ses == 2026) & (real.f < '2026-01-01') & real.e_min.notna() & real.sp.notna() & (real.e_min >= 18)]
    for c in STATS:
        R = pd.concat([tr] * 5); mu = .6 * R['e_' + c] + .4 * R['u_' + c]; x = np.floor((mu + rng.normal(0, 1, len(R)) * 1.6 * np.sqrt(mu.clip(lower=.5))).clip(lower=0)) + .5
        X = filas(R, c, x); m = lgb.LGBMClassifier(n_estimators=350, learning_rate=.03, num_leaves=15, min_child_samples=400, subsample=.6, subsample_freq=1, colsample_bytree=.7, monotone_constraints=[0] * 20 + [-1, -1], verbose=-1, random_state=0, n_jobs=2)
        m.fit(X, (R[c] > x).astype(int)); MOD[c] = m.booster_; mt = .6 * te['e_' + c] + .4 * te['u_' + c]; xt = np.floor(mt) + .5; q = m.booster_.predict(filas(te, c, xt)); y = (te[c] > xt).astype(int)
        print(c, len(tr), 'fuera de muestra 2025-26: media modelo', q.mean().round(3), 'real', y.mean().round(3), 'Brier', ((q - y) ** 2).mean().round(4), 'constante', (y.mean() * (1 - y.mean())).round(4))
    pickle.dump(MOD, open(S + '/proy.pkl', 'wb')); BP, con = bajas_parte(S, G, R0); print('partidos con parte', len(con), BP.est.value_counts().to_dict())
    F = con_bajas(J, BP[BP.est.isin(['Out', 'Doubtful']) & (BP.l_min >= 15)]); F = F.merge(BP[['id', 'j', 'est']], on=['id', 'j'], how='left'); F['con_parte'] = F.id.isin(con); F.to_parquet(S + '/jf.parquet'); BP.to_parquet(S + '/bp.parquet'); print(len(F))
    k = F[F.con_parte & F.est.isin(['Out', 'Questionable', 'Probable', 'Doubtful'])]; print(k.groupby('est').juega.mean())
