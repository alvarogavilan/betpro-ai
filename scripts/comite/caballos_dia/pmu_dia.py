exec(open(__file__.replace("pmu_dia.py", "pmu_base.py")).read())
al = recta.groupby(D.mk).first()
uno = np.ones(len(D))
ms, _ = memoria(D.hip.astype(str) + recta, xc, 20); 
for kk in (1, 3): 
    A, B, K = previas(np.bincount(k, D.e * xc), np.bincount(k, xc * xc)); senal(f'cajón: sesgo del mismo día k{kk}', (A / (B + 10 * kk))[k] * xc, K[k] >= 2)
# descontando el sesgo habitual del hipódromo (lo «nuevo» de ese día)
A, B, K = previas(np.bincount(k, (D.e - ms * xc) * xc), np.bincount(k, xc * xc)); nd = (A / (B + 10))[k]; senal('cajón: sesgo del día menos el habitual', nd * xc, K[k] >= 2)
senal('cajón: habitual + del día', (ms + nd) * xc, K[k] >= 2)
A, B, K = previas(np.bincount(k, D.e * xc), np.bincount(k, xc * xc), al.values); senal('cajón: mismo día y misma distancia', (A / (B + 10))[k] * xc, K[k] >= 1)
senal('cajón: memoria pista×distancia (días previos)', ms * xc)
mg, _ = memoria(D.hip.astype(str) + recta + D.fecha.str[5:7], xc, 20); senal('cajón: memoria pista×distancia×mes', mg * xc)
# última semana en la misma pista (posición de la valla que dura varios días)
rr = np.zeros(len(D)); q = pd.DataFrame({'h': D.hip, 'd': D.dia, 'a': (D.e - ms * xc) * xc, 'b': xc * xc}).groupby(['h', 'd'])[['a', 'b']].sum().reset_index(); q['i'] = pd.to_datetime(q.d, unit='D'); q = q.sort_values(['h', 'i'])
for c in 'ab': q['R' + c] = q.set_index('i').groupby('h')[c].rolling('16D', closed='left').sum().values
rr = D[['hip', 'dia']].merge(q, left_on=['hip', 'dia'], right_on=['h', 'd'], how='left'); senal('cajón: sesgo de los 15 días previos', (rr.Ra / (rr.Rb + 10)).fillna(0).values * xc)
A, B, K = previas(np.bincount(k, D.e * xp), np.bincount(k, xp * xp)); senal('peso: sesgo del mismo día', (A / (B + 10))[k] * xp, K[k] >= 2)
l1 = np.clip(D.lp.values, -2.5, 2.5); A, B, K = previas(np.bincount(k, D.e * l1), np.bincount(k, l1 * l1)); senal('favoritismo: sesgo del mismo día', (A / (B + 10))[k] * l1, K[k] >= 2)
# jinete y entrenador en racha ese día
for c in ('jinete', 'entrenador'):
    q = D[['mid', c, 'h', 'e', 'mk']].copy(); q['i'] = q.index; q = q.dropna(subset=[c]).sort_values(['mid', c, 'h']); g = q.groupby(['mid', c], sort=False); s = (g.e.cumsum() - q.e) / (g.cumcount() + 3); gap = q.h - g.h.shift(1); s = s.where(gap >= 25)
    senal(f'{c}: racha del mismo día', s.reindex(D.index).fillna(0).values)
    s, B = memoria(D[c].fillna(-1), uno, 50); senal(f'{c}: memoria', np.where(D[c].notna(), s, 0), B >= 50)
    s, B = memoria(D[c].fillna(-1).astype(str) + D.hip, uno, 30); senal(f'{c}×pista: memoria', np.where(D[c].notna(), s, 0), B >= 20)
s, B = memoria(D.jinete.fillna(-1).astype(str) + '|' + D.entrenador.fillna(-1).astype(str), uno, 20); senal('jinete×entrenador: memoria', np.where(D.jinete.notna() & D.entrenador.notna(), s, 0), B >= 10)
# cambio de jinete (a mejor)
mj, _ = memoria(D.jinete.fillna(-1), uno, 50); g = D.assign(mj=mj).groupby('caballo'); ant = g.mj.shift(1); cam = D.jinete.ne(g.jinete.shift(1)) & g.jinete.shift(1).notna(); senal('cambio a mejor jinete', (mj - ant).fillna(0).values, cam)
print('variantes', len({(a, b) for a, b, *_ in V}))
