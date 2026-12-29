"""¿La regla del calor vive de aperturas mal anotadas? Uso: calor_sin_raras.py <dir verano> <dir gfs>"""
import sys,io,contextlib,pathlib
with contextlib.redirect_stdout(io.StringIO()): exec(open(pathlib.Path(__file__).parents[1]/'verano'/'mlb_revision.py').read())
M['mv']=M.ci-M.ap; print('aperturas raras (|mov| ≥ 2) por año',M.groupby('temp').mv.apply(lambda v:round((v.abs()>=2).mean(),3)).to_dict())
CO_=CO; S2=M[M.pm1>=CO_]; S1=M[M.x>=14.1]
for n,z in (('víspera Open-Meteo',S2),('GFS',S1)):
    print(n,'todas',inf(z.u),'| |mov|<2',inf(z[z.mv.abs()<2].u),'| |mov|<1,5',inf(z[z.mv.abs()<1.5].u),'| al cierre',inf(ga(z,z.ci,z.c_mas.fillna(1.9))),{int(y):inf(w[w.mv.abs()<2].u) for y,w in z.groupby('temp')})
for n,m in (('Más siempre',M.mv.abs()<2),('Más siempre, raras',M.mv.abs()>=2)): print(n,inf(M[m].u))
print('línea mejor posible: peor de apertura y cierre',inf(ga(S2,np.maximum(S2.ap,S2.ci),S2.q)),inf(ga(S1,np.maximum(S1.ap,S1.ci),S1.q)))
