"""Resumen conjunto de la regla fija (descriptivo, después de los exámenes). Uso: rafagas_resumen.py <base.pkl> <dir calendario>"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from comun import *
D = carga(*sys.argv[1:3]); D = D[D.tot.notna() & (D.cub != True) & (D.raf >= 30)]; pe = lambda d, k: pd.Series(np.where(d.pts < d.tot - k, .909, np.where(d.pts > d.tot - k, -1., 0.)), d.index)
print('todo', tx(inf(D.uM)), '| un punto peor', tx(inf(pe(D, 1))), '| dos', tx(inf(pe(D, 2)))); N = D[~D.temp.between(2012, 2019)]; print('fuera de lo usado para elegir', tx(inf(N.uM)), '| un punto peor', tx(inf(pe(N, 1))), '| cuota 3 % peor', tx(inf(N.uM.where(N.uM <= 0, .909 - .0573))))
P = D[D.temp >= 2022]; print('solo con previsión (2022-26)', tx(inf(P.uM)), '| un punto peor', tx(inf(pe(P, 1))), '| por temporada', P.groupby('temp').size().to_dict(), '| por mes', P.groupby(P.t.dt.month).size().to_dict())
for n, d in (('todo', D), ('no usado', N)):
    for c in ('sid',):
        b = d.groupby(c).uM.sum().nlargest(3).index; print(n, 'sin los 3 mejores estadios', tx(inf(d.uM[~d[c].isin(b)])))
    s = d.groupby('dia').uM.sum(); print(n, 'z por día', round(s.sum() / (s ** 2).sum() ** .5, 2)); g = d.groupby('temp').uM.mean(); print(n, 'temporadas positivas', (g > 0).sum(), 'de', len(g))
