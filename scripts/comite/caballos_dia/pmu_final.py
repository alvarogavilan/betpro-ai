"""Logit condicional reentrenado cada año SOLO con años anteriores (y opcional árbol encima). Uso: python pmu_final.py <pmu_galope.parquet> <salida.parquet> [--ciego]"""
src = open(__file__.replace('pmu_final.py', 'pmu_modelo.py')).read(); src = src[:src.index("mu, sd = X[t]")]
exec(src.replace("__file__.replace('pmu_modelo.py', 'pmu_base.py')", "__file__.replace('pmu_final.py', 'pmu_base.py')"))
D['ano'] = D.fecha.str[:4].astype(int); an = D.ano.values; w_ = D.w.values.astype(float)
def soft(v, kk, m): mx = np.full(m, -1e9); np.maximum.at(mx, kk, v); e = np.exp(v - mx[kk]); return e / np.bincount(kk, e, minlength=m)[kk]
def ajusta(tr, b0):
    kt = pd.factorize(k[tr])[0]; mt = kt.max() + 1; Xt = Z[tr]; wt = w_[tr]
    def f(b): P = soft(Xt @ b, kt, mt); return -np.log(P[wt == 1]).sum() + (b ** 2).sum(), -(Xt.T @ (wt - P)) + 2 * b
    return minimize(f, b0, jac=True, method='L-BFGS-B').x
q = np.full(len(D), np.nan); NOM = nom
for a in range(2013, an.max() + 1):
    tr = an < a; mu, sd = X[tr].mean(0), X[tr].std(0); Z = (X - mu) / sd; b0 = np.zeros(X.shape[1]); b0[0] = sd[0]; b = ajusta(tr, b0); te = an == a; kk = pd.factorize(k[te])[0]; q[te] = soft(Z[te] @ b, kk, kk.max() + 1)
print('coef. último año', dict(zip(nom, b.round(3).tolist())))
if '--arbol' in sys.argv:
    import lightgbm as lgb
    LG = lambda v: np.log(v / (1 - v)); XA = np.column_stack([X, D.n, D.dist, D.cajon, D.dia % 365]); q2 = np.full(len(D), np.nan)
    for a in range(2016, an.max() + 1):
        tr = (an < a) & np.isfinite(q); te = an == a
        m = lgb.train(dict(objective='binary', learning_rate=.03, num_leaves=15, min_data_in_leaf=2000, feature_fraction=.5, bagging_fraction=.7, bagging_freq=1, lambda_l2=50, verbose=-1, num_threads=2, seed=1), lgb.Dataset(XA[tr], w_[tr], init_score=LG(q[tr])), 200)
        v = LG(q[te]) + m.predict(XA[te], raw_score=True); e = 1 / (1 + np.exp(-v)); kk = pd.factorize(k[te])[0]; q2[te] = e / np.bincount(kk, e)[kk]
    q = q2
D['q'] = q; D['ev'] = D.q * D.cuota; D = D.join(pd.DataFrame(X, columns=['x_' + n for n in nom], index=D.index)[['x_cajon_dia', 'x_cajon_habitual', 'x_entrenador_mem', 'x_jinete_mem']])
D[['fecha', 'mid', 'rid', 'hip', 'dist', 'num', 'cajon', 'caballo', 'jinete', 'entrenador', 'cuota', 'p', 'q', 'ev', 'r', 'w', 'fase', 'ano', 'mk', 'n'] + [c for c in D if c.startswith('x_')]].to_parquet(sys.argv[2])
S = D[D.q.notna() & (D.cuota <= 40)].copy(); S['kel'] = (S.ev - 1) / (S.cuota - 1)
for f in ['ENTRENO', 'ELEGIR'] + ['CIEGO'] * CIEGO:
    m = (D.fase == f) & D.w & D.q.notna(); print(f, 'logloss mercado', round(-np.log(D.p[m]).mean(), 4), 'modelo', round(-np.log(D.q[m]).mean(), 4), 'carreras', m.sum())
    for u in (1, 1.05, 1.1, 1.15, 1.2):
        s = S[(S.fase == f) & (S.ev >= u)]; 
        if len(s) < 20: continue
        def z(w): return (s.r * w).sum() / w.sum() * 100, (s.r * w).sum() / np.sqrt(((s.r * w) ** 2).sum())
        print(f'  ev≥{u:<5} n {len(s):>6} plana {z(s.r*0+1)[0]:+5.1f}% z {z(s.r*0+1)[1]:+5.2f} | a ganar fijo {z(1/s.cuota)[0]:+5.1f}% z {z(1/s.cuota)[1]:+5.2f} | Kelly {z(s.kel)[0]:+5.1f}% z {z(s.kel)[1]:+5.2f} | A/E {s.w.sum()/s.p.sum():.2f} cuota mediana {s.cuota.median()}')
