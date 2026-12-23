"""Modelo justo del directo, SIN precios del directo: jugadas de cdn.nba.com (HF cdechoch/nba-data-archive, Apache-2.0) 2020-21 a 2023-24
+ línea de cierre. (a) P(gana local | segundos, margen, prob. previa); (b) P(puntos que faltan > x | segundos, |margen|, total previo).
Uso: python3 modelo_directo.py <dir_cdn> <base.parquet> <salida.pkl>"""
import glob, pickle, sys
import lightgbm as lgb, numpy as np, pandas as pd
from scipy.stats import norm
E = []
for f in sorted(glob.glob(sys.argv[1] + '/cdn_*202[0-3].parquet')):
    d = pd.read_parquet(f, columns=['gameId', 'timeActual', 'period', 'clock', 'scoreHome', 'scoreAway', 'orderNumber', 'actionType'])
    m = d.clock.str.extract(r'PT(\d+)M([\d.]+)S').astype(float); d['c'] = m[0] * 60 + m[1]
    d['w'] = pd.to_datetime(d.timeActual, utc=True, errors='coerce', format='ISO8601'); E.append(d.sort_values(['gameId', 'orderNumber']))
E = pd.concat(E); E['sh'], E['sa'] = E.scoreHome.astype(float), E.scoreAway.astype(float)
g = E.groupby('gameId').agg(ini=('w', 'min'), ph=('sh', 'max'), pa=('sa', 'max'), per=('period', 'max')).reset_index()
g['fecha'] = g.ini.dt.tz_convert('America/New_York').dt.strftime('%Y-%m-%d')
b = pd.read_parquet(sys.argv[2]); b['fe'] = pd.to_datetime(b.fecha).dt.strftime('%Y-%m-%d')
x = g.merge(b[['fe', 'ph', 'pa', 'sp_c', 'to_c', 'id']], left_on=['fecha', 'ph', 'pa'], right_on=['fe', 'ph', 'pa']).drop_duplicates('gameId', keep=False).dropna(subset=['sp_c', 'to_c'])
print('partidos cdn', len(g), 'con línea', len(x))
E = E.merge(x[['gameId', 'sp_c', 'to_c', 'ph', 'pa']], on='gameId')
E['s'] = np.where(E.period <= 4, (4 - E.period) * 720 + E.c, E.c); E['ot'] = (E.period > 4).astype(int)
E = E[E.s.notna()]; rng = np.random.default_rng(1)
E = E[rng.random(len(E)) < 0.2]                                             # muestra de instantes
E['m'] = E.sh - E.sa; E['l0'] = np.clip(-E.sp_c / 6.4, -4, 4)                 # logit previo ≈ −hándicap/6,4 (se recalibra abajo)
E['y'] = (E.ph > E.pa).astype(int); E['rem'] = E.ph + E.pa - E.sh - E.sa
u = x.copy(); from sklearn.linear_model import LogisticRegression
lr = LogisticRegression(C=1e6).fit(u[['sp_c']], (u.ph > u.pa).astype(int)); K = -lr.coef_[0][0]; E['l0'] = -E.sp_c * K; print('logit previo = −hándicap ×', round(K, 4))


def fg(s, m, l0, ot): r = np.sqrt(np.maximum(s, 1)); return np.c_[s, m, l0, ot, m / np.sqrt(s + 15), l0 * np.sqrt(np.minimum(s, 2880) / 2880)]


MG = lgb.LGBMClassifier(n_estimators=400, learning_rate=0.04, num_leaves=31, min_child_samples=1500, subsample=.7, subsample_freq=1, monotone_constraints=[0, 1, 1, 0, 1, 1], verbose=-1, random_state=0, n_jobs=2)
MG.fit(fg(E.s, E.m, E.l0, E.ot), E.y)
# puntos que faltan: clasificación con desplazamiento x alrededor de lo esperado
R = E[E.ot == 0]; R = pd.concat([R] * 2); esp = R.to_c * R.s / 2880; sd = np.sqrt(np.maximum(R.s, 20)) * 0.42
off = np.round(esp + rng.normal(0, 1, len(R)) * (sd * 1.3 + 2)) + 0.5; off = np.maximum(off, 0.5)


def ft(s, am, to, falta): e = to * s / 2880; return np.c_[s, am, to, falta - e, (falta - e) / np.sqrt(s + 30), falta]


MT = lgb.LGBMClassifier(n_estimators=500, learning_rate=0.04, num_leaves=31, min_child_samples=1500, subsample=.7, subsample_freq=1, monotone_constraints=[0, 0, 1, -1, -1, -1], verbose=-1, random_state=0, n_jobs=2)
MT.fit(ft(R.s, R.m.abs(), R.to_c, off), (R.rem > off).astype(int))
# margen final: P(margen final del local > x)
R = E[E.ot == 0]; esm = R.m - R.sp_c * R.s / 2880; sdm = np.sqrt(np.maximum(R.s, 10)) * 0.245; x = np.round(esm + rng.normal(0, 1, len(R)) * (sdm * 1.3 + 1)) + 0.5


def fm(s, m, sp, x): e = m - sp * s / 2880; return np.c_[s, m, sp, x - e, (x - e) / np.sqrt(s + 15), x]


MM = lgb.LGBMClassifier(n_estimators=500, learning_rate=0.04, num_leaves=31, min_child_samples=1500, subsample=.7, subsample_freq=1, monotone_constraints=[0, 0, 0, -1, -1, 0], verbose=-1, random_state=0, n_jobs=2)
MM.fit(fm(R.s, R.m, R.sp_c, x), (R.ph - R.pa > x).astype(int))
pickle.dump(dict(mg=MG.booster_, mt=MT.booster_, mm=MM.booster_, K=K), open(sys.argv[3], 'wb')); print('ok', len(E), len(R))
