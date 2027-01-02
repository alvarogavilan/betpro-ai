import numpy as np, pandas as pd; from evalua import zd
Z = pd.read_pickle('/tmp/claude-0/s/121186258727/scratchpad/Z26.pkl').sort_values('u').drop_duplicates(['id', 'j', 'c', 'casa', 'k'], keep='last'); X = pd.read_pickle('datos/X.pkl')[['id', 'j', 'c', 'k', 'med', 'qb']]; J = Z.drop(columns=['med', 'qb'], errors='ignore').merge(X, on=['id', 'j', 'c', 'k']); print('líneas iguales en las dos', len(J))
for e, d in (('2025-26', J[J.f < '2026-07-01']), ('2026-27', J[J.f >= '2026-10-01']), ('2026-27 con cuota DK anterior a T+10', J[(J.f >= '2026-10-01') & (J.u <= 10)]), ('2026-27 hora posterior', J[(J.f >= '2026-10-01') & (J.u > 10)])):
    print(e)
    for v, n in (('med', 'Kalshi'), ('qb', 'mezcla')):
        for l in ('Más', 'Menos'):
            p, o, y = (d[v], d.co, d.y) if l == 'Más' else (1 - d[v], d.cu, 1 - d.y)
            for u in (0, .03): m = (p * o - 1 >= u) & o.between(1.3, 4); r = zd((y * o - 1)[m], d.f[m]); print(f'   {n:7s} {l:5s} ≥{u:.2f} ROI {r[1]:+6.1f}% n {r[0]:5d} z {r[2]:+.2f} esperado {100 * (p * o - 1)[m].mean():+.1f}%')
