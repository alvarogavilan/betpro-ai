"""Descriptivo, sin apuestas y solo fases abiertas: cuántos puntos falla la línea por cada punto que se aleja de la media (0 = bien puesta; béisbol universitario, −0,44)."""
from fase1 import *
B=pd.read_pickle('/home/user/ag_datos/mapa/base.pkl'); P=pd.read_pickle('/home/user/ag_datos/prim/tabla.pkl')
def pen(n,y,x,dia):
    k=(y.notna()&x.notna()).values; y,x,dia=y[k].values,x[k].values,np.asarray(dia)[k]; x=x-x.mean(); b=(x*y).sum()/(x**2).sum(); e=(y-y.mean()-b*x)*x; s=pd.Series(e).groupby(dia).sum(); print(f'{n:30s} n {len(y):6d} pendiente {b:+.3f} ± {np.sqrt((s**2).sum())/(x**2).sum():.3f} z {b*(x**2).sum()/np.sqrt((s**2).sum()):+.1f}')
u=B[B.liga=='college-baseball']; pen('béisbol universitario',u.ph+u.pa-u.to,u.to-12.8,u.d); pen('pret. MLB',P.gl+P.gv-P.to,P.to-P.groupby('y').to.transform('mean'),P.run)
for m,d in T[T.fase.isna()|(T.fase<2)].groupby('m'):
    if m[:2] in('C5','C7'): continue
    for l,z in (d.groupby('liga') if m[:2]=='C4' else [(m,d)]): 
        z=z[(z.res-z.L).abs()!=1] if l=='CFL' else z
        pen(l,z.res-z.L,z.L-z.c,z.dia)
