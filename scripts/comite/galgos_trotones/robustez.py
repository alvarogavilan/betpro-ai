"""Robustez de lo que pasa el CIEGO. Uso: python3 -I robustez.py <dir galgos> <dir trotones> <dir tiempo> g1 | python3 -I robustez.py m2 <parquet de modelo2 con --ciego>"""
import sys, numpy as np, pandas as pd
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from motor import *
np.seterr(all='ignore')
def fila(nom, r, k, fs, m, w=None):
    print(f'{nom:<46}' + ' | '.join(f"{F[:3]} n {q.sum()} {a['roi']:+.2f}% z {a['z']:+.2f}" for F in FASES for q in [m & (fs == F)] if q.sum() >= 20 for a in [est(r[q], k[q]) if w is None else estw(r[q], w[q], k[q])]))
rng = np.random.default_rng(3)
if sys.argv[1] == 'm2':
    X = pd.read_parquet(sys.argv[2]); X = X[X.ok & X.bkpct.between(.99, 1.06) & X.lypct.between(.94, 1.01) & (X.ly > 1.01)].reset_index(drop=True); f, o, c, q, k, fs = (X[a].values for a in ['f', 'ly', 'c', 'q', 'mk', 'fase']); o = o.astype(float); an = X.fecha.dt.year.values
    ev = ((1 - q) * (1 - c) - q * (o - 1)) / (o - 1); r = rl(f, o, c); m = ev >= .04
    for u in (.03, .04, .05, .06): fila(f'en contra, ventaja ≥{u}', r, k, fs, ev >= u)
    fila('cuota 3 % peor', rl(f, 1 + (o - 1) * 1.03 if False else o * 1.03, c), k, fs, m); fila('comisión 5 %', rl(f, o, .05), k, fs, m); fila('al BSP en vez del libro', rl(f, X.bspr.values.astype(float), c), k, fs, m)
    t = X[m].groupby('pista').size().sort_values(ascending=False).index[:5]; fila('sin las 5 pistas con más apuestas', r, k, fs, m & ~X.pista.isin(t).values)
    for b, lo, hi in [('<2', 1, 2), ('2-4', 2, 4), ('4-20', 4, 20), ('≥20', 20, 999)]: fila(f'cuota {b}', r, k, fs, m & (o >= lo) & (o < hi))
    # deslizamiento: el precio cogible frente al medio del propio libro y al medio cruzado
    print('mediana lay/back', round(float(np.median(X.ly[m] / X.bk[m])), 3), 'lay/VWAP', round(float(np.median(X.ly[m] / X.vwap[m])), 3), 'cuota mediana', np.median(o[m])); print('por año', {int(a): (int((m & (an == a)).sum()), round(float(r[m & (an == a)].mean() * 100), 1)) for a in np.unique(an) if a >= 2023})
    ba = pd.cut(o, [1, 1.5, 2, 3, 5, 8, 15, 30, 1e9], labels=False)
else:
    X = prepara('Greyhounds', *sys.argv[1:4], True); cl = ['tab', 'pista', 'd10']; b18 = X.tab.between(1, 8).values; f, c, k, fs = X.f.values, X.c.values, X.mk.values, X.fase.values; o = X.bsp.values.astype(float); an = X.fecha.dt.year.values
    v = X.ok.values & (o < 30) & (o > 1.01) & (X.fase2 != 'MEM').values; r = rl(f, o, c); se, sp, g = memoria(X, cl, b18, X.e.values, X.pp.values); s2, p2, _ = memoria(X, cl, b18, X.e.values, X.pp.values, 365)
    m = v & (se / (sp + 20) <= -.2)
    for K in (10, 20, 40):
        for u in (.10, .15, .20, .25): fila(f'K {K}, umbral −{u}', r, k, fs, v & (se / (sp + K) <= -u))
    fila('K 20, −0,2, ventana de un año', r, k, fs, v & (s2 / (p2 + 20) <= -.2)); fila('cuota 3 % peor', rl(f, o * 1.03, c), k, fs, m); fila('comisión 5 %', rl(f, o, .05), k, fs, m); base.COM = c
    for e_, S in (('20 €', 34.), ('50 €', 85.), ('100 €', 170.)): base.S = S; ri, wi = lay_imp(f, o, X.bvol.values); fila(f'arriesgando {e_} con impacto', ri, k, fs, m, wi)
    t = pd.Series(r[m & (fs == 'CIEGO')]).groupby(g[m & (fs == 'CIEGO')]).sum().sort_values(ascending=False).index[:5]; fila('sin las 5 celdas que más ganan a ciegas', r, k, fs, m & ~np.isin(g, t)); fila('BSP < 8', r, k, fs, m & (o < 8)); fila('BSP 8-30', r, k, fs, m & (o >= 8))
    B = X[m & (fs == 'CIEGO')]; print('celdas a ciegas', B.groupby(cl).size().sort_values(ascending=False).head(12).to_dict(), 'total', B.groupby(cl).ngroups); print('por cajón', B.groupby('tab').size().to_dict(), 'estado', B.est.value_counts().to_dict())
    print('A/E', {F: round(float(X.f[m & (fs == F)].sum() / X.p[m & (fs == F)].sum()), 3) for F in FASES}); print('por año', {int(a): (int((m & (an == a)).sum()), round(float(r[m & (an == a)].mean() * 100), 1)) for a in np.unique(an) if a >= 2021})
    me = pd.Series(r[m]).groupby(X.fecha[m].dt.to_period('M').values).agg(['size', 'sum']); print('meses en positivo a ciegas', int((me['sum'][me.index >= '2025-03'] > 0).sum()), 'de', int((me.index >= '2025-03').sum()), '; mejor/peor en unidades', round(me['sum'][me.index >= '2025-03'].max(), 1), round(me['sum'][me.index >= '2025-03'].min(), 1))
    import json; J = {(a['sede'].split('|')[1], int(a['dist']), int(a['cajon'])) for a in json.load(open(Path(__file__).resolve().parent.parent / 'carreras_sesgos/celdas_galgos_lay.json'))}; ya = np.array([(p, d, t) in J for p, d, t in zip(X.pista, X.d10, X.tab)]); fila('dentro de las 48 celdas del 15/12', r, k, fs, m & ya); fila('fuera de esas 48', r, k, fs, m & ~ya)
    ba = pd.cut(X.bsp, [1, 1.5, 2, 3, 5, 8, 15, 30, 1e9], labels=False).values; X = X[['fase']]; m0 = m; r = np.where(v, r, np.nan)
i = np.flatnonzero(m & (fs == 'CIEGO')); real = r[i].mean(); s = np.zeros(500)
for z in np.unique(ba[i]):
    pool = np.flatnonzero((ba == z) & (fs == 'CIEGO') & np.isfinite(r)); nz = int((ba[i] == z).sum()); s += np.array([r[rng.choice(pool, nz)].sum() for _ in range(500)])
s /= len(i); print(f'500 repartos al azar (misma banda de cuota): media {s.mean()*100:+.2f}%, máximo {s.max()*100:+.2f}%, real {real*100:+.2f}%, p {(1+(s>=real).sum())/501:.3f}')
