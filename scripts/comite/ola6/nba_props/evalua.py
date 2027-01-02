"""Une modelo y precio, mezcla y 60 variantes. Uso: evalua.py previo|ciego   (previo no enseña nada del CIEGO)"""
import sys, pickle, warnings, math, numpy as np, pandas as pd, lightgbm as lgb
from scipy.stats import nbinom
from scipy.special import logit, expit
warnings.filterwarnings('ignore'); Q = sys.argv[1]; ST = ['pts', 'reb', 'ast', 'tpm', 'stl', 'blk']
E1, E2 = '2026-10-20', '2026-11-19'; fee = lambda p: .07 * p * (1 - p)
M = pickle.load(open('datos/m25.pkl', 'rb')); TE, MD = M['TE'], M['MD']; M3 = {c: lgb.Booster(model_str=s) for c, s in M['M3'].items()}; XP = lambda c: ['mu', 'k', 'kmu', 'lp', 'mm', 'ms', 'tit', 'absp', 'sp', 'min_sd', 'g', 'fta_m', 'nj', 'n_eq', 'r_l']


def prob(c, D, k, MD=MD, M3=M3):
    cu, al = MD[c]; a = np.asarray(al)[np.digitize(D.ms / D.mm, cu)]; n = 1 / a; mu = D['mu_' + c].values; lp = logit(np.clip(nbinom.sf(k - 1, n, n / (n + mu)), 1e-5, 1 - 1e-5))
    X = pd.DataFrame({'mu': mu, 'k': k, 'kmu': (k - mu) / np.sqrt(mu + .3), 'lp': lp, **{x: D[x].values for x in ('mm', 'ms', 'tit', 'absp', 'sp', 'min_sd', 'g', 'fta_m', 'nj', 'n_eq')}, 'r_l': D[f'r_{c}_l'].values}); return expit(lp + M3[c].predict(X[XP(c)], raw_score=True))


def proyecta(X):
    X = X.merge(TE.drop(columns=['tipo']), on=['id', 'j']); X['q'] = np.nan
    for c in ST: i = (X.c == c).values; X.loc[i, 'q'] = prob(c, X[i], X.k[i].values) if i.any() else np.nan
    i = (X.c == 'dd').values; X.loc[i, 'q'] = X.p_dd[i]; return X


def mezcla(X):
    """a + b·logit(precio) + c·logit(modelo); en ENTRENO cruzada por días pares/impares"""
    from sklearn.linear_model import LogisticRegression
    X['qb'] = np.nan; X['lm'], X['lq'] = logit(X.med.clip(.01, .99)), logit(X.q.clip(.002, .998)); dia = pd.to_datetime(X.fecha).dt.dayofyear % 2; C = []
    for c in ST + ['dd']:
        i = X.c == c; e = i & (X.et == 0) & X.y.isin([0, 1]); f = lambda m: LogisticRegression(C=1e6).fit(X.loc[m, ['lm', 'lq']], X.y[m])
        T = f(e); m = i & (X.et > 0); X.loc[m, 'qb'] = T.predict_proba(X.loc[m, ['lm', 'lq']])[:, 1]
        for v in (0, 1): m = i & (X.et == 0) & (dia == v); X.loc[m, 'qb'] = f(e & (dia != v)).predict_proba(X.loc[m, ['lm', 'lq']])[:, 1]
        # z de c agrupada por día (remuestreo de días)
        d = X[e]; g = {k: v for k, v in d.groupby('fecha')}; rng = np.random.default_rng(0); ks = list(g); b = []
        for _ in range(60): s = pd.concat([g[k] for k in rng.choice(ks, len(ks))]); b.append(LogisticRegression(C=1e6).fit(s[['lm', 'lq']], s.y).coef_[0][1])
        C.append((c, len(d), T.intercept_[0], *T.coef_[0], np.std(b)))
    print('\nMEZCLA (ajustada en ENTRENO): peso del precio y peso del modelo'); [print(f'  {c:4s} n {n:6d}  a {a:+.3f}  precio {b:.2f}  modelo {m:+.2f} (z {m / s:+.1f})') for c, n, a, b, m, s in C]; return X


def zd(y, g):
    y = np.asarray(y, float); ok = ~np.isnan(y); y, g = y[ok], np.asarray(g)[ok]; n = len(y)
    if n < 20: return n, np.nan, 0.
    m = y.mean(); s = pd.Series(y - m).groupby(g).sum().values; G = len(s); ee = math.sqrt((s ** 2).sum() * G / (G - 1)) / n; return n, 100 * m, m / ee


def prepara(f='datos/K.parquet'):
    X = pd.read_parquet(f); X = proyecta(X); n = len(X); X = X[(X.con_parte == 1) & ~X.est.isin(['Out', 'Doubtful']) & X.tipo.ne(1) & X.y.notna()].copy(); X['et'] = np.where(X.fecha <= E1, 0, np.where(X.fecha <= E2, 1, 2)); X['med'] = (X.am + 1 - X.an) / 2; print('líneas con modelo', n, 'utilizables', len(X), X.groupby('et').size().to_dict(), 'días', X.groupby('et').fecha.nunique().to_dict()); return X


def lados(X, lo=.02):
    A = X.assign(l='Más', p=X.am, pm=X.q, pb=X.qb, g_=X.y); B = X.assign(l='Menos', p=X.an, pm=1 - X.q, pb=1 - X.qb, g_=1 - X.y); Z = pd.concat([A, B], ignore_index=True); Z = Z[Z.p.between(lo, 1 - lo)]
    Z['co'] = Z.p + fee(Z.p); Z['gan'] = Z.g_ / Z.co - 1; Z['em'], Z['eb'] = Z.pm - Z.co, Z.pb - Z.co; Z['d'] = (Z.med - .5).abs(); return Z


def variantes(Z):
    """lista (familia, nombre, filas)"""
    U = ['id', 'j', 'c']; N = Z[Z.p.between(.05, .95)]; V = []
    def mod(d, col, u): d = d[d[col] >= u]; return d.sort_values(col, ascending=False).drop_duplicates(U)
    def pri(d): d = d[d.med.between(.28, .72)]; return d.sort_values(['d', 'k']).drop_duplicates(U)
    C4 = N[N.c.isin(['pts', 'reb', 'ast', 'tpm'])]; S6 = N[N.c.isin(ST)]; LS = ('Más', 'Menos'); L = lambda d, l: d[d.l == l]
    for l in LS:
        for u in (.05, .10): V.append(('G1', f'modelo ≥{u:.2f}, todo → {l}', mod(L(S6, l), 'em', u)))
        for u in (.01, .03): V.append(('G2', f'mezcla ≥{u:.2f}, todo → {l}', mod(L(S6, l), 'eb', u)))
        for c in ST: V.append(('G3', f'modelo ≥0.05, {c} → {l}', mod(L(S6[S6.c == c], l), 'em', .05)))
        est = (C4.e_pts >= 20)
        for f, n, m, sin in (('N1', 'suplente que sale de titular', (C4.tit == 1) & (C4.tit_10 <= .3), 1), ('N2', '1.er partido sin la estrella', est & (C4.e_n == 1), 1), ('N3', '2.º partido sin la estrella', est & (C4.e_n == 2), 0), ('N4', 'nuevo en el equipo (≤5)', (C4.n_eq <= 5) & (C4.nj > 20), 1)):
            V.append((f, f'{n}, modelo ≥0.05 → {l}', mod(L(C4[m], l), 'em', .05)))
            if sin: V.append((f, f'{n}, sin modelo → {l}', pri(L(C4[m], l))))
        for c in ('stl', 'blk', 'tpm'):
            for k in (1, 2): V.append(('N5', f'{c} ≥{k}, modelo ≥0.05 → {l}', mod(L(N[(N.c == c) & (N.k == k)], l), 'em', .05)))
        P = Z[(Z.c == 'pts')]
        V.append(('N6', f'30 o más puntos, modelo ≥0.03 → {l}', mod(L(P[P.k >= 30], l), 'em', .03))); V.append(('N6', f'30 o más, precio del Más ≤0.25, sin modelo → {l}', L(P[(P.k >= 30) & (P.am <= .25)], l).sort_values('k').drop_duplicates(U))); V.append(('N6', f'40 o más puntos, modelo ≥0.03 → {l}', mod(L(P[P.k >= 40], l), 'em', .03)))
        D = N[N.c == 'dd']; V.append(('N7', f'doble-doble, modelo ≥0.05 → {l}', mod(L(D, l), 'em', .05))); V.append(('N7', f'doble-doble, sin modelo → {l}', L(D, l)))
    T = L(C4[(C4.tit == 1) & (C4.mm >= 24) & (C4.sp.abs() >= 12)], 'Menos')
    for n, d in (('puntos', T[T.c == 'pts']), ('4 estadísticas', T)): V.append(('N8', f'titular, hándicap ≥12, {n}, modelo ≥0.05 → Menos', mod(d, 'em', .05))); V.append(('N8', f'titular, hándicap ≥12, {n}, sin modelo → Menos', pri(d)))
    return sorted(V, key=lambda v: v[0])


def calib(X, ets, tit):
    print(f'\nCALIBRACIÓN {tit}: Brier ×1000 (menos es mejor) y pérdida logarítmica'); br = lambda p, y: 1000 * ((p - y) ** 2).mean(); ll = lambda p, y: -(y * np.log(p.clip(.003, .997)) + (1 - y) * np.log((1 - p).clip(.003, .997))).mean()
    Y = X[X.et.isin(ets) & X.y.isin([0, 1]) & X.med.between(.03, .97)]; C4 = Y.c.isin(['pts', 'reb', 'ast', 'tpm'])
    G = [(c, Y.c == c) for c in ST + ['dd']] + [('TODO', Y.c != ''), ('suplente→titular', C4 & (Y.tit == 1) & (Y.tit_10 <= .3)), ('1.º sin estrella', C4 & (Y.e_pts >= 20) & (Y.e_n == 1)), ('2.º sin estrella', C4 & (Y.e_pts >= 20) & (Y.e_n == 2)), ('nuevo en equipo', C4 & (Y.n_eq <= 5) & (Y.nj > 20)), ('30+ puntos', (Y.c == 'pts') & (Y.k >= 30)), ('titular, hándicap ≥12', C4 & (Y.tit == 1) & (Y.sp.abs() >= 12))]
    for n, m in G:
        d = Y[m]
        if len(d) < 50: continue
        df = ((d.q - d.y) ** 2 - (d.med - d.y) ** 2) * 1000; z = zd(df + 1e-12, d.fecha)[2]; print(f'  {n:22s} n {len(d):6d} real {d.y.mean():.3f} precio {d.med.mean():.3f} modelo {d.q.mean():.3f} | Brier modelo {br(d.q, d.y):6.1f} precio {br(d.med, d.y):6.1f} mezcla {br(d.qb, d.y):6.1f} (modelo−precio z {z:+.1f}) | log modelo {ll(d.q, d.y):.4f} precio {ll(d.med, d.y):.4f} mezcla {ll(d.qb, d.y):.4f}')


if __name__ == '__main__':
    X = mezcla(prepara()); Z = lados(X); X.drop(columns=[c for c in X if X[c].dtype == object and c not in ('c', 'fecha', 'est')]).to_pickle('datos/X.pkl'); calib(X, [0], 'ENTRENO'); calib(X, [1], 'ELEGIR')
    V = variantes(Z); print(f'\n{len(V)} VARIANTES  (ROI % · n · z por día)'); f = lambda r: f'{r[1]:+6.1f}% n{r[0]:5d} z{r[2]:+5.2f}'; pasa = []
    for fa, n, d in V:
        r = [zd(d.gan[d.et == e], d.fecha[d.et == e]) for e in (0, 1)]; ok = all(x[0] >= 100 and x[1] > 0 and x[2] >= 1 for x in r); pasa += [(fa, n, d)] if ok else []; m = d.et < 2; print(f'  {fa} {n:62s} {f(r[0])} | {f(r[1])} | cuota media {1 / d.p[m].mean() if m.any() else 0:.2f} {"→ PASA A CIEGO" if ok else ""}')
    print('\npasan', len(pasa), 'de', len(V), '(por azar ~', round(len(V) * .159 ** 2, 1), ')')
    if Q == 'ciego':
        calib(X, [2], 'CIEGO')
        for fa, n, d in pasa:
            d = d[d.et == 2]; r = zd(d.gan, d.fecha); p = .5 * math.erfc(r[2] / 2 ** .5); print(f'  CIEGO {fa} {n}: {f(r)} p {p:.4f} listón {.05 / len(pasa):.4f}', 'APRUEBA' if r[0] >= 100 and r[1] >= 3 and r[2] >= 2 and p < .05 / len(pasa) else 'no aprueba')
