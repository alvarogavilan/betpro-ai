"""Proyección en tres pisos: minutos → media de cada estadística → probabilidad de cada línea. Uso: modelo.py <última temporada de ajuste> <temporadas a proyectar, con comas> <salida>
Nada de precios de jugador. Dentro del ajuste, las medias que alimentan el piso 3 son de temporadas dejadas fuera (5 bloques)."""
import sys, warnings, pickle, time, numpy as np, pandas as pd, lightgbm as lgb
from scipy.stats import nbinom
from scipy.special import logit, expit
warnings.filterwarnings('ignore'); H, PR, OUT = int(sys.argv[1]), [int(x) for x in sys.argv[2].split(',')], sys.argv[3]; T0 = time.time()
ST = ['pts', 'reb', 'ast', 'tpm', 'stl', 'blk']; F = pd.read_parquet('datos/F.parquet'); F = F[(F.ses >= 2012) & (F.nj >= 5) & F.sp.notna() & F.to_c.notna()]
TR = F[(F.ses <= H) & F.tipo.isin([2, 3, 5])].reset_index(drop=True); TE = F[F.ses.isin(PR)].reset_index(drop=True); w = .93 ** (H - TR.ses.values)
B = dict(verbose=-1, n_jobs=3, seed=0, bagging_freq=1, bagging_fraction=.7, feature_fraction=.6)
XM = 'min_c min_m min_l min_sd min_1 min_2 minT minS n_minT n_minS tit tit_l tit_1 tit_10 nj n_eq traspaso ng desc ult4 salta des_eq des_r absp sp to_c v_min vg_min v_pts dv_min dvg_min dv_pts w_min w_n e_pts e_n pfr g loc tipo'.split()
XS = lambda c: ['mm', 'mu0', f'r_{c}_m', f'r_{c}_l', f'{c}_c', f'd_{c}', 'w_' + c, 'impl', 'impl_r', 'ritmo', 'ritmo_r', 'dv_pts', 'dv_reb', 'dv_ast', 'dvg_reb', 'dvg_min', 'v_pts', 'w_min', 'min_b', 'min_sd', 'tit', 'tit_l', 'fga_c', 'fga_m', 'fta_m', 'e_pts', 'e_n', 'sp', 'n_eq', 'desc', 'g', 'ng', 'loc']
blo = TR.ses.map({s: k % 5 for k, s in enumerate(sorted(TR.ses.unique()))}).values


def dos(cols, y, obj, rondas, hojas=31, ini=None, ini_te=None, **k):
    """predicción dejada-fuera para TR y predicción de TE con todo TR"""
    P = {**B, **dict(objective=obj, learning_rate=.05, num_leaves=hojas, min_data_in_leaf=400, **k)}; o = np.zeros(len(TR)); ds = lambda m: lgb.Dataset(TR.loc[m, cols], y[m], weight=w[m], init_score=None if ini is None else ini[m])
    for b in range(5): o[blo == b] = lgb.train(P, ds(blo != b), rondas).predict(TR.loc[blo == b, cols], raw_score=ini is not None)
    return o, lgb.train(P, ds(np.ones(len(TR), bool)), rondas).predict(TE[cols], raw_score=ini is not None)


TR['mm'], TE['mm'] = dos(XM, TR['min'].values, 'regression', 300); r = np.abs(TR['min'] - TR.mm).values; TR['ms'], TE['ms'] = dos(XM, r, 'regression', 120); TR['mm'], TE['mm'] = TR.mm.clip(1, 44), TE.mm.clip(1, 44)
mae = lambda d, a: np.abs(d['min'] - d[a]).mean(); print('minutos: error medio ajuste', round(mae(TR, 'mm'), 3), 'proyectadas', round(mae(TE, 'mm'), 3), 'media reciente', round(np.abs(TE['min'] - TE.min_b).mean(), 3), round(time.time() - T0), 's', flush=True)
MD = {}
for c in ST:
    for D in (TR, TE): D['mu0'] = (D.mm * D['b_' + c]).clip(lower=.01)
    o, t = dos(XS(c), TR[c].fillna(0).values, 'poisson', 160, ini=np.log(TR.mu0.values)); TR['mu_' + c] = np.exp(o) * TR.mu0; TE['mu_' + c] = np.exp(t) * TE.mu0
    # dispersión: var = mu + a·mu² por tramos de riesgo de minutos
    q = TR.ms / TR.mm; cu = np.quantile(q, [.2, .4, .6, .8]); al = []
    for k in range(5): m = np.digitize(q, cu) == k; mu = TR['mu_' + c][m]; al.append(max(1e-3, ((TR[c][m] - mu) ** 2 - mu).sum() / (mu ** 2).sum()))
    MD[c] = (cu, al); dev = lambda D, a: (D[a] - D[c] * np.log(D[a])).mean(); print(c, 'pérdida Poisson: modelo', round(dev(TE, 'mu_' + c), 4), 'base', round(dev(TE, 'mu0'), 4), 'media real/modelo', round(TE[c].mean() / TE['mu_' + c].mean(), 3), 'alfa', np.round(al, 3), round(time.time() - T0), 's', flush=True)


def sup(c, D, k):
    """P(X ≥ k) binomial negativa"""
    cu, al = MD[c]; a = np.asarray(al)[np.digitize(D.ms / D.mm, cu)]; n = 1 / a; return nbinom.sf(k - 1, n, n / (n + D['mu_' + c].values))


XP = lambda c: ['mu', 'k', 'kmu', 'lp', 'mm', 'ms', 'tit', 'absp', 'sp', 'min_sd', 'g', 'fta_m', 'nj', 'n_eq', 'r_l']
def fil(c, D, k): lp = logit(np.clip(sup(c, D, k), 1e-5, 1 - 1e-5)); mu = D['mu_' + c].values; return pd.DataFrame({'mu': mu, 'k': k, 'kmu': (k - mu) / np.sqrt(mu + .3), 'lp': lp, **{x: D[x].values for x in ('mm', 'ms', 'tit', 'absp', 'sp', 'min_sd', 'g', 'fta_m', 'nj', 'n_eq')}, 'r_l': D[f'r_{c}_l'].values}), lp
rng = np.random.default_rng(0); M3 = {}
for c in ST:
    X, y, ww, lps = [], [], [], []; cu, al = MD[c]; S = TR[TR.mm >= 10]; wS = .93 ** (H - S.ses.values)
    for rep in range(3):
        u = rng.uniform(.03, .93, len(S)); a = np.asarray(al)[np.digitize(S.ms / S.mm, cu)]; n = 1 / a; k = np.maximum(1, nbinom.ppf(u, n, n / (n + S['mu_' + c].values)).astype(int) + rng.integers(0, 2, len(S))); x, lp = fil(c, S, k); X.append(x); y.append((S[c].values >= k).astype(int)); ww.append(wS); lps.append(lp)
    X, y, ww, lps = pd.concat(X), np.concatenate(y), np.concatenate(ww), np.concatenate(lps)
    M3[c] = lgb.train({**B, **dict(objective='binary', learning_rate=.04, num_leaves=12, min_data_in_leaf=3000)}, lgb.Dataset(X[XP(c)], y, weight=ww, init_score=lps), 120)
def prob(c, D, k): x, lp = fil(c, D, k); return expit(lp + M3[c].predict(x[XP(c)], raw_score=True))
# doble-doble
for D in (TR, TE):
    for c in ('pts', 'reb', 'ast'): D['q_' + c] = sup(c, D, 10)
    D['qpr'], D['qpa'], D['qra'] = D.q_pts * D.q_reb, D.q_pts * D.q_ast, D.q_reb * D.q_ast
o, TE['p_dd'] = dos('q_pts q_reb q_ast qpr qpa qra dd_l mm ms tit g absp dv_reb'.split(), TR.dd.values, 'binary', 90, 12)
# calibración fuera de muestra, sin precios: todas las líneas que suelen existir
E = TE[(TE.mm >= 15) & (TE.tipo != 1)]; rej = dict(pts=(10, 15, 20, 25, 30, 35, 40), reb=(4, 6, 8, 10, 12), ast=(2, 4, 6, 8, 10), tpm=(1, 2, 3, 4, 5), stl=(1, 2, 3), blk=(1, 2, 3))
for c in ST: print(c, ' '.join(f'≥{k}: {prob(c, E, np.full(len(E), k)).mean():.3f}/{(E[c] >= k).mean():.3f}' for k in rej[c]), '(modelo/real)')
print('dobles-dobles', E.p_dd.mean().round(4), E.dd.mean().round(4))
keep = 'id j eq riv ses tipo f g tit tit_l tit_1 tit_10 min_b min_1 min_m nj n_eq traspaso desc salta sp to_c mm ms min pts reb ast tpm stl blk dd con_parte est e_pts e_n v_min dv_min w_min w_pts pts_m'.split() + ['mu_' + c for c in ST] + ['p_dd']
pickle.dump(dict(TE=TE, MD=MD, M3={c: m.model_to_string() for c, m in M3.items()}, keep=keep), open(OUT, 'wb')); print('hecho', round(time.time() - T0), 's')
