"""Bloques B (antes del partido, sorteo hecho) y C (descanso) con operaciones reales de Polymarket y Kalshi.  python3 -I bloque_bc.py <ops.pkl> <t20.pkl> <odi.pkl> <S20.pkl> <ab.json> [--ciego]"""
import sys, os, math, json, warnings, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); warnings.filterwarnings('ignore')
from modelo import X1, LO, estado
from sklearn.linear_model import LogisticRegression
F = pd.read_pickle(sys.argv[1]); T20 = pd.read_pickle(sys.argv[2]); ODI = pd.read_pickle(sys.argv[3]); S20 = pd.read_pickle(sys.argv[4]); ab = json.load(open(sys.argv[5]))
print('mercados', F.groupby(['f_m', 'fmt', 'g']).size().to_dict(), 'incoherentes', int(F.malo.sum()))
F = F[~F.malo & F.r1m.isin([0, 1]) & (F.res != 'no result')].copy(); F['vol'] = F.ops.map(lambda o: sum(x[3] for x in o)); F = F.sort_values('vol', ascending=False).drop_duplicates('id').sort_values(['fecha', 'id']).reset_index(drop=True)
lg = lambda p: np.log(np.clip(p, .01, .99) / (1 - np.clip(p, .01, .99)))
def coste(f, p): return p + (.01 + .05 * p * (1 - p) if f == 'poly' else .07 * p * (1 - p))
def pre(r, a, b, ultimo):   # precio de tomador de cada lado en la ventana (minutos desde el inicio)
    o = {}
    for t, s, p, u in r.ops:
        m = (t - r.ini) / 60
        if a <= m <= b and .02 <= p <= .98 and u >= 1 and (ultimo or s not in o): o[s] = coste(r.f_m if hasattr(r, 'f_m') else r.f, p)
    return o.get(0), o.get(1)
n = len(F); c1, c2 = F.fecha.iloc[n // 2], F.fecha.iloc[3 * n // 4]; F['fase'] = np.where(F.fecha < c1, 'T', np.where(F.fecha < c2, 'E', 'C')); print('partidos', n, 'cortes', c1, c2, F.fase.value_counts().to_dict())
F['src'] = F.f_x if 'f_x' in F else F.f_m
P0 = [pre(r, -25, 0, True) for r in F.assign(f_m=F.src).itertuples()]; F['a1'], F['a2'] = zip(*P0); F['a1'] = F.a1.astype(float); F['a2'] = F.a2.astype(float)
# modelo previo: Elo + jugadores + perseguir en el estadio, ajustado con cricsheet hasta 2025-06 (antes de todos los precios menos 21)
F['pm'] = np.nan
for fmt, A in (('T20', T20), ('ODI', ODI)):
    for g in ('male', 'female'):
        a = A[(A.g == g) & (A.fecha < '2025-06') & (A.fecha >= '2012') & (A.nelo >= 8) & A.gan.notna()]; Q = lambda d: np.c_[lg(d.elo1), d.sq1 - d.sq2, d.cha, np.ones(len(d))]; k = (F.fmt == fmt) & (F.g == g)
        if k.any(): F.loc[k, 'pm'] = LogisticRegression(fit_intercept=False).fit(Q(a), a.gan == a.eq1).predict_proba(Q(F[k]))[:, 1]
def est(r): n = len(r); return (n, round(float(r.mean()), 3), round(float(r.mean() / (r.std() / math.sqrt(n))), 2) if r.std() else 0.) if n > 2 else (n, np.nan, np.nan)
V = []; REG = {}
def add(nom, m, lado, a='a1', b='a2'):
    m = np.asarray(m, bool); la = np.asarray(lado) if np.ndim(lado) else np.full(len(F), lado); c = np.where(la, F[a], F[b]); w = np.where(la, F.r1m == 1, F.r1m == 0); k = m & ~np.isnan(c) & (c < .985)
    y = F[k].assign(r=(w / c - 1)[k], c=c[k]); REG[nom] = y; V.append([nom] + [q for f in 'TE' for q in est(y.r[y.fase == f])])
C100 = F.cha * 100
for u in (4, 8): add(f'B1 estadio persigue ≥{u} → persigue', C100 >= u, False); add(f'B1 estadio defiende ≥{u} → defiende', C100 <= -u, True); add(f'B1 los dos lados {u}', C100.abs() >= u, (C100 < 0).values)
so = F.sorteo == F.eq1
for u in (4, 8):
    m = ((C100 >= u) & so) | ((C100 <= -u) & ~so); add(f'B2 decisión equivocada ≥{u} → rival', m, (C100 < 0).values)
for u in (4, 7): add(f'B3 desgaste ≥{u} → defiende', F.n21 >= u, True); add(f'B3 desgaste ≥{u} → persigue', F.n21 >= u, False)
def modelo(tag, p, a, b, base=True):
    ea, eb = p - F[a], 1 - p - F[b]; la = (ea.fillna(-9) >= eb.fillna(-9)).values; e = np.where(la, ea, eb); c = np.where(la, F[a], F[b])
    for u in (.05, .10): add(f'{tag} ≥{u}', base & (e >= u), la, a, b); add(f'{tag} ≥{u} no favorito', base & (e >= u) & (c < .5), la, a, b); add(f'{tag} ≥{u} favorito', base & (e >= u) & (c >= .5), la, a, b)
modelo('B4 modelo', F.pm, 'a1', 'a2', F.nelo >= 8)
# C: descanso
pc = [pre(r, *((115, 125) if r.fmt == 'T20' else (255, 270)), False) for r in F.assign(f_m=F.src).itertuples()]; F['d1'], F['d2'] = zip(*pc); F['d1'] = F.d1.astype(float); F['d2'] = F.d2.astype(float)
norm = (F.met == '') & (F.overs == np.where(F.fmt == 'T20', 20, 50)) & ((F.b1 >= np.where(F.fmt == 'T20', 114, 294)) | (F.w1 == 10)); F['pd'] = np.nan
SO = estado(ODI[(ODI.met == '') & (ODI.overs == 50) & (ODI.nelo >= 6) & (ODI.fecha >= '2008') & (ODI.res != 'no result') & ((ODI.b1 >= 294) | (ODI.w1 == 10))], {0}, 50); SO = SO[SO.y.notna()]; SO['parr'] *= 1
for fmt, S, N in (('T20', S20[S20.o == 0], 20), ('ODI', SO, 50)):
    for g in ('male', 'female'):
        k = norm & (F.fmt == fmt) & (F.g == g)
        if k.sum() == 0: continue
        t = S[(S.g == g) & (S.f < '2025-06-01')]; z = estado(F[k].drop(columns=['f_x', 'f_y', 'f_m'], errors='ignore').assign(f=pd.to_datetime(F[k].fecha)), {0}, N)
        q = lambda s: s.assign(bl=s.bl * 120 / (N * 6)) if N != 20 else s
        z['p'] = LO().fit(X1(q(t)), t.y).predict_proba(X1(q(z)))[:, 1]; F.loc[k, 'pd'] = 1 - F[k].id.map(z.set_index('id').p)
v = F[(F.fase != 'C') & F.pd.notna() & F.d1.notna() & F.d2.notna()]; ll = lambda p, y: round(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)), 4); pr = v.d1 / (v.d1 + v.d2)
for x in ('T20', 'ODI'): k = v.fmt == x; print('descanso', x, 'n', k.sum(), 'log-pérdida precio', ll(pr[k], v.r1m[k]), 'modelo', ll(v.pd[k].clip(.01, .99), v.r1m[k]))
for x in ('T20', 'ODI'):
    k = F.fmt == x; modelo(f'C {x} modelo', F.pd, 'd1', 'd2', k)
    m = lg(np.where(F.d1.notna() & F.d2.notna(), F.d1 / (F.d1 + F.d2), np.nan)); pb = pd.Series(1 / (1 + np.exp(-(ab[0] * m + ab[1] * lg(F.pd)))))
    for u in (.03, .06, .10): ea, eb = pb / F.d1 - 1, (1 - pb) / F.d2 - 1; la = (ea >= eb).values; add(f'C {x} mezcla ≥{u}', k & (np.maximum(ea, eb) >= u), la, 'd1', 'd2')
    d = 10 if x == 'T20' else 20
    for n_, m_ in (('de muchas', F.par >= d), ('de pocas', F.par <= -d)): add(f'C {x} estadio {n_} → defiende', k & norm & m_, True, 'd1', 'd2'); add(f'C {x} estadio {n_} → persigue', k & norm & m_, False, 'd1', 'd2')
V = pd.DataFrame(V, columns=['regla', 'nT', 'roiT', 'zT', 'nE', 'roiE', 'zE']); V['pasa'] = (V.nT >= 30) & (V.nE >= 15) & (V.roiT > 0) & (V.roiE > 0) & (V.zT > 1) & (V.zE > 1)
print(len(V), 'variantes; pasan', V.pasa.sum()); print(V.to_string(index=False))
if '--ciego' in sys.argv:
    for r in V[V.pasa].regla: y = REG[r]; c = y[y.fase == 'C']; print('CIEGO', r, est(c.r), c.groupby(c.fecha.str[:7]).r.agg(['size', 'mean']).round(2).to_dict('index'), 'coste', round(c.c.mean(), 3))
F.drop(columns='ops').to_pickle('/tmp/claude-0/s/121186258727/scratchpad/crq/F_bc.pkl')
