"""Casas de EE. UU. guardadas por ESPN (en disco): margen y calibración, modelo ajustado solo hasta 2022-23. Última cuota guardada; las ausencias son las reales. Informa, no aprueba."""
import pickle, warnings, numpy as np, pandas as pd, lightgbm as lgb; warnings.filterwarnings('ignore')
from evalua import prob, zd, ST
from scipy.special import logit; from sklearn.linear_model import LogisticRegression
M = pickle.load(open('datos/m23.pkl', 'rb')); M3 = {c: lgb.Booster(model_str=s) for c, s in M['M3'].items()}
D = pd.read_parquet('/home/user/ag_datos/ola2_disciplina_basket/dk_nba.parquet', columns='id casa c j lc co cu'.split()); D = D[D.c.isin(ST) & D.lc.notna() & D.co.notna() & (D.lc % 1 == .5)].drop_duplicates(['id', 'j', 'c', 'casa', 'lc'], keep='last'); D['mar'] = 1 / D.co + 1 / D.cu - 1; D = D[D.mar.between(.03, .12)]; D['po'] = (1 / D.co) / (1 + D.mar)
TE = M['TE']; X = D.groupby(['id', 'j', 'c', 'lc']).agg(po=('po', 'mean'), nc=('po', 'size'), co=('co', 'max'), cu=('cu', 'max'), mar=('mar', 'mean'), co1=('co', 'median'), cu1=('cu', 'median')).reset_index().merge(TE, on=['id', 'j']); X['k'] = (X.lc + .5).astype(int); X['q'] = np.nan
for c in ST: i = (X.c == c).values; X.loc[i, 'q'] = prob(c, X[i], X.k[i].values, M['MD'], M3)
X['y'] = [r >= k for r, k in zip(np.select([X.c == c for c in ST], [X[c] for c in ST]), X.k)]; X['y'] = X.y.astype(float); X['f'] = X.f.astype(str); print('líneas', len(X), 'margen medio', X.mar.mean().round(4), X.groupby('ses').size().to_dict())
X['lm'], X['lq'] = logit(X.po.clip(.03, .97)), logit(X.q.clip(.01, .99))
C4 = X.c.isin(['pts', 'reb', 'ast', 'tpm']); est = C4 & (X.e_pts >= 20)
for n, m in [(c, X.c == c) for c in ST] + [('TODO', X.c != ''), ('suplente→titular', C4 & (X.tit == 1) & (X.tit_10 <= .3)), ('1.º sin estrella', est & (X.e_n == 1)), ('2.º sin estrella', est & (X.e_n == 2)), ('nuevo en equipo', C4 & (X.n_eq <= 5) & (X.nj > 20)), ('titular, hándicap ≥12', C4 & (X.tit == 1) & (X.sp.abs() >= 12))]:
    d = X[m]; br = lambda p: 1000 * ((p - d.y) ** 2).mean(); z = zd(1000 * ((d.q - d.y) ** 2 - (d.po - d.y) ** 2) + 1e-9, d.f)[2]; l = LogisticRegression(C=1e6).fit(d[['lm', 'lq']], d.y).coef_[0]; r = zd(100 * (d.y - d.po) / 100 + 1e-9, d.f)
    print(f'  {n:22s} n {len(d):6d} real {d.y.mean():.3f} casa {d.po.mean():.3f} modelo {d.q.mean():.3f} (real−casa z {r[2]:+.1f}) Brier modelo {br(d.q):.1f} casa {br(d.po):.1f} (z {z:+.1f}) peso casa {l[0]:.2f} modelo {l[1]:+.2f}')
print('DISCREPANCIA modelo − casa y lo real (puntos)'); X['gap'] = X.q - X.po
for a, b in ((-1, -.1), (-.1, -.05), (-.05, .05), (.05, .1), (.1, 1)): d = X[(X.gap > a) & (X.gap <= b)]; r = zd(d.y - d.po + 1e-9, d.f); print(f'  {a:+.2f}..{b:+.2f} n {len(d):6d} modelo {100 * d.gap.mean():+5.1f} real {r[1]:+5.1f} (z {r[2]:+.1f})')
