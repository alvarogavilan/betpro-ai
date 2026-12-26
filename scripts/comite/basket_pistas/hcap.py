# Familia M. Uso: python3 hcap.py <base.pkl>
import sys, numpy as np, pandas as pd
from motor import *
B = pd.read_pickle(sys.argv[1])
for lig, D, c1, c2 in (('NBA', B['nba'], 2016, 2020), ('WNBA', B['wnba'], 2021, 2023)):
    D = apuestas(D[D.tipo != 1].reset_index(drop=True).copy()); D['f'] = fases(D, c1, c2); x = (D.ph - D.pa + D.sp).clip(-35, 35).values; me = D.fecha.dt.month.astype(str)
    def doble(kh, ka, vh, va):  # memoria por equipo con dos filas por partido
        k = [z for p in zip(kh, ka) for z in p]; v = [z for p in zip(vh, va) for z in p]; o = memo(k, np.repeat(D.dia.values, 2), v, 730, 20); return o[::2], o[1::2]
    a = memo(D.h.astype(str) + '|' + D.sede.astype(str), D.dia, x, 730, 20); b = memo(D.a.astype(str), D.dia, -x, 730, 20); mh, ma = doble(D.h.astype(str) + '|' + me, D.a.astype(str) + '|' + me, x, -x); th, ta = doble(D.h.astype(str) + '|' + me, D.a.astype(str) + '|' + me, D.z, D.z)
    print('\n===', lig); m = ~np.isnan(x) & (D.f < 3).values
    for n, p in (('local en su pista', a), ('visitante fuera', -b), ('equipo en ese mes (local − visitante)', mh - ma)): q = m & ~np.isnan(p); print(n, 'corr', np.corrcoef(p[q], x[q])[0, 1].round(4)); cola(f'{lig} hándicap: {n}', D, p, .1, (('alto', 'uH'), ('bajo', 'uV')), siempre=True)
    cola(f'{lig} total: equipos en ese mes', D, th + ta, .1, siempre=True)
fin()
