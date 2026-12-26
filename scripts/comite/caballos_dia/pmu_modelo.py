"""Modelo conjunto (logit condicional por carrera) sobre la cuota PMU. Coeficientes SOLO con ENTRENO. Uso: python pmu_modelo.py <pmu_galope.parquet> [--ciego]"""
exec(open(__file__.replace('pmu_modelo.py', 'pmu_base.py')).read())
from scipy.optimize import minimize
uno = np.ones(len(D)); F = {}
lpn = np.log(D.p.values); F['logp'] = lpn; F['logp2'] = (lpn + 2.3) ** 2
ms, _ = memoria(D.hip.astype(str) + recta, xc, 20); F['cajon_habitual'] = ms * xc
A, B, K = previas(np.bincount(k, (D.e - ms * xc) * xc), np.bincount(k, xc * xc)); F['cajon_dia'] = (A / (B + 10))[k] * xc
for c in ('jinete', 'entrenador'):
    s, B = memoria(D[c].fillna(-1), uno, 50); F[c + '_mem'] = np.where(D[c].notna(), s, 0)
    s, B = memoria(D[c].fillna(-1).astype(str) + D.hip, uno, 30); F[c + '_pista'] = np.where(D[c].notna(), s, 0)
    q = D[['mid', c, 'h', 'e']].dropna(subset=[c]).sort_values(['mid', c, 'h']); g = q.groupby(['mid', c], sort=False); s = (g.e.cumsum() - q.e) / (g.cumcount() + 3); F[c + '_dia'] = s.where(q.h - g.h.shift(1) >= 25).reindex(D.index).fillna(0).values
s, B = memoria(D.jinete.fillna(-1).astype(str) + '|' + D.entrenador.fillna(-1).astype(str), uno, 20); F['pareja'] = s
s, B = memoria(D.caballo, uno, 4); F['caballo'] = s
g = D.groupby('caballo'); F['ult'] = g.e.shift(1).fillna(0).values; F['peso'] = xp; F['descanso'] = np.log1p((D.dia - g.dia.shift(1)).fillna(40).clip(0, 300)).values; F['debuta'] = (g.cumcount() == 0).values.astype(float)
# --- segunda tanda: forma reciente, cambio de jinete, categoría, no linealidad del cajón, sesgo del día por zona y por distancia parecida
def forma(c, dias, kk):
    q = D[[c, 'dia', 'e']].dropna(subset=[c]).groupby([c, 'dia']).e.agg(['sum', 'size']).reset_index().sort_values([c, 'dia']); q['i'] = pd.to_datetime(q.dia, unit='D'); r = q.set_index('i').groupby(c)[['sum', 'size']].rolling(f'{dias}D', closed='left').sum()
    q['s'] = np.nan_to_num(r['sum'].values) / (np.nan_to_num(r['size'].values) + kk); return D[[c, 'dia']].merge(q[[c, 'dia', 's']], on=[c, 'dia'], how='left').s.fillna(0).values
F['entr_30d'] = forma('entrenador', 30, 15); F['jin_30d'] = forma('jinete', 30, 15); F['cambio_jin'] = np.where(D.jinete.ne(g.jinete.shift(1)) & g.jinete.shift(1).notna(), F['jinete_mem'] - pd.Series(F['jinete_mem']).groupby(D.caballo).shift(1).fillna(0), 0)
for z_, m_ in (('dentro', xc < -.5), ('fuera', xc > .5)):
    m_ = m_.astype(float); A, B, K = previas(np.bincount(k, D.e * m_), np.bincount(k, m_)); F['dia_' + z_] = (A / (B + 10))[k] * m_; s, _ = memoria(D.hip.astype(str) + recta, m_, 30); F['hab_' + z_] = s * m_
A, B, K = previas(np.bincount(k, D.e * xc), np.bincount(k, xc * xc), recta.groupby(D.mk).first().values); F['cajon_dia_dist'] = (A / (B + 10))[k] * xc
q = pd.DataFrame({'h': D.hip, 'd': D.dia, 'a': (D.e - ms * xc) * xc, 'b': xc * xc}).groupby(['h', 'd'])[['a', 'b']].sum().reset_index(); q['i'] = pd.to_datetime(q.d, unit='D'); q = q.sort_values(['h', 'i'])
for c in 'ab': q['R' + c] = q.set_index('i').groupby('h')[c].rolling('16D', closed='left').sum().values
rr = D[['hip', 'dia']].merge(q, left_on=['hip', 'dia'], right_on=['h', 'd'], how='left'); F['cajon_15d'] = (rr.Ra / (rr.Rb + 10)).fillna(0).values * xc
s, _ = memoria(D.caballo.astype(str) + D.hip, uno, 4); F['cab_pista'] = s; s, _ = memoria(D.caballo.astype(str) + '|' + recta, uno, 4); F['cab_dist'] = s
pre = np.log1p(pd.to_numeric(D.desc.str.extract(r'([\d ]+)€')[0].str.replace(' ', ''), errors='coerce')); F['sube_clase'] = (pre - pre.groupby(D.caballo).shift(1)).fillna(0).clip(-2, 2).values
F['alarga'] = np.log(D.dist / g.dist.shift(1)).replace([np.inf, -np.inf], 0).fillna(0).values
F['favdia'] = 0 * lpn; A, B, K = previas(np.bincount(k, D.e * np.clip(D.lp, -2.5, 2.5)), np.bincount(k, np.clip(D.lp, -2.5, 2.5) ** 2)); F['favdia'] = (A / (B + 10))[k] * np.clip(D.lp.values, -2.5, 2.5)
nom = list(F); X = np.column_stack([np.nan_to_num(F[n]) for n in nom]); mu, sd = X[t].mean(0), X[t].std(0); X = (X - mu) / sd
def soft(v, kk, m): mx = np.full(m, -1e9); np.maximum.at(mx, kk, v); e = np.exp(v - mx[kk]); return e / np.bincount(kk, e, minlength=m)[kk]
kt = pd.factorize(k[t])[0]; mt = kt.max() + 1; wt = D.w.values[t].astype(float); Xt = X[t]
def f(b):
    P = soft(Xt @ b, kt, mt); return -(np.log(P[wt == 1])).sum() + 1.0 * (b ** 2).sum(), -(Xt.T @ (wt - P)) + 2 * b
b0 = np.zeros(len(nom)); b0[0] = sd[0]; r = minimize(f, b0, jac=True, method='L-BFGS-B'); b = r.x
print('coeficientes (por desviación típica):', dict(zip(nom, b.round(3))))
D['q'] = soft(X @ b, k, D.mk.max() + 1); bs = b0.copy()
for fs in ['ENTRENO', 'ELEGIR'] + ['CIEGO'] * CIEGO:
    m = (D.fase == fs) & D.w; print(fs, 'logloss mercado', round(-np.log(D.p[m]).mean(), 4), 'modelo', round(-np.log(D.q[m]).mean(), 4), 'carreras', m.sum())
D['ev'] = D.q * D.cuota; D['ano'] = D.fecha.str[:4]
def tabla(sel, et):
    for u in sel:
        out = f'{et} {u:<5}'
        for fs in ['ENTRENO', 'ELEGIR'] + ['CIEGO'] * CIEGO:
            q = D[(D.fase == fs) & (D[et] >= u) & (D.cuota <= 40)]
            if len(q) < 20: out += f' | {fs[:3]} n {len(q)}'; continue
            out += f' | {fs[:3]} n {len(q):>6} ROI {q.r.mean()*100:+5.1f}% z {q.r.mean()/(q.r.std()/len(q)**.5):+5.2f} A/E {q.w.sum()/q.p.sum():.2f} cuota {q.cuota.mean():.1f}'
        print(out)
tabla([.9, 1, 1.05, 1.1, 1.15, 1.2, 1.3, 1.5], 'ev')
D['vent'] = D.q / D.p; tabla([1.1, 1.2, 1.3, 1.4, 1.5, 1.7], 'vent')
D[['fecha', 'mid', 'rid', 'hip', 'dist', 'num', 'cajon', 'cuota', 'p', 'q', 'ev', 'vent', 'r', 'w', 'fase', 'ano', 'mk', 'n']].to_parquet('/home/user/ag/pmu_pred.parquet')

rng = np.random.default_rng(7)  # cuota de elección con error; se cobra la final
for err in (.1, .2):
    z = np.exp(rng.normal(0, err, len(D))); D['p2'] = D.p / z; D['p2'] /= D.p2.groupby(D.mk).transform('sum'); v = np.log(D.q / D.p); D['q2'] = D.p2 * np.exp(v); D['q2'] /= D.q2.groupby(D.mk).transform('sum'); D['evr'] = D.q2 * D.cuota * D.p / D.p2
    print('cuota con error', err); tabla([1, 1.05, 1.1], 'evr')
print('\npor año, ev ≥ 1:', D[(D.ev >= 1) & (D.cuota <= 40)].groupby('ano').r.agg(['size', 'mean']).round(3).T.to_dict())
