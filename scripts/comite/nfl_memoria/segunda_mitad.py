"""2.ª ronda R: línea de 2.ª mitad (SBR 2007-21). Uso: python3 -I segunda_mitad.py <t.pkl> <sbr_nfl.csv>"""
import sys, os
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import estudio as E
g = E.g; s = pd.read_csv(sys.argv[2]).drop_duplicates('game_id', keep=False); g = g.merge(s, on='game_id', how='left'); assert len(g) == len(E.g)
z = (g.total - g.pts_1h - g.to_h2).values; ok = ~np.isnan(z); f = np.where(g.season <= 2013, 1, np.where(g.season <= 2017, 2, 3)); E.f = f
print('partidos con línea 2H', ok.sum(), {k: int((ok & (f == k)).sum()) for k in (1, 2, 3)}, '| control: total final < puntos 1.ª mitad:', int((g.total < g.pts_1h).sum()), '| puntos 2H − línea', round(np.nanmean(z[f < 3]), 2))
UU = {'Menos': np.where(ok, E.paga(-z, 1.909), np.nan), 'Más': np.where(ok, E.paga(z, 1.909), np.nan)}; H, A = E.H, E.A
def reg(n, m, l): E.reg(f'{n} → 2.ª mitad {l}', np.where(np.asarray(pd.Series(np.asarray(m)).fillna(False).astype(bool)), UU[l], np.nan), f, g.season.values)
for l in UU: print('base', l, ' | '.join(E.tx(E.info(UU[l][f == k])) for k in (1, 2)))
# memoria solo con partidos con línea
def memo(cl):
    i = np.where(ok)[0]; sub = E.g; viejo = E.g, E.dia; E.g = E.g.iloc[i].reset_index(drop=True); E.dia = viejo[1][i]
    p = E.memo([(a, k.iloc[i].reset_index(drop=True)) for a, k in cl], np.clip(z[i], -21, 21), 730, 20); E.g, E.dia = viejo; o = np.full(len(z), np.nan); o[i] = p; return o
S = lambda c: c.astype(str)
for n, c in (('memoria estadio', [(1, S(g.stadium_id))]), ('memoria dos entrenadores', [(1, S(H.coach)), (1, S(A.coach))]), ('memoria dos QB', [(1, S(H.qb)), (1, S(A.qb))])):
    p = memo(c); q = (f < 3) & ~np.isnan(p); print(n, 'r', round(np.corrcoef(p[q], z[q])[0, 1], 3)); reg(n, E.cola(p, 'bajo'), 'Menos'); reg(n, E.cola(p, 'alto'), 'Más')
fr = lambda x: x.b_FR + x.b_CB + x.b_S; hh = g.gametime.fillna('').str[:2]
reg('defensa ≥ 3 bajas', (fr(H) >= 3) | (fr(A) >= 3), 'Más'); reg('línea ofensiva ≥ 2 bajas', (H.b_OL >= 2) | (A.b_OL >= 2), 'Menos'); reg('≥ 2 con enfermedad', (H.ill >= 2) | (A.ill >= 2), 'Menos')
reg('defendió ≥ 75 jugadas y ≤ 7 días', ((H.prev_def >= 75) & (H.rest <= 7)) | ((A.prev_def >= 75) & (A.rest <= 7)), 'Más'); reg('visitante en Denver', g.stadium_id == 'DEN00', 'Más')
reg('Florida sep-oct 13 h', g.stadium_id.isin(['MIA00', 'TAM00', 'JAX00']) & g.fecha.dt.month.isin([9, 10]) & (hh == '13'), 'Más'); reg('lluvia ≥ 3 mm', g.aire & (g.ll_tot >= 3), 'Menos')
print('variantes', len(E.RES), 'pasan', sum(r[5] for r in E.RES))
