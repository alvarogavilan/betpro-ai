"""Inspección de B5 en hombres SOLO en ENTRENO+ELEGIR: cajas incompletas, equipos, años."""
import sys; sys.argv=['x','ncaab']; exec(open('b_basket.py').read().split("if __name__")[0])
D['fx']=D.fase; M=A[A['var'].str.contains('≥3 bajas contra')&(A.fase<3)].copy()
mn={(g,e):(sum(v[0] for v in j.values()),len(j),sum(v[1] for v in j.values())) for g,s,t,e,j in P}
M['min'],M['nj'],M['pj']=zip(*[mn[D.id[i],e] for i,e in zip(M.i,M['eq'])]); M['pts']=[D.ph[i] if D.h[i]==e else D.pa[i] for i,e in zip(M.i,M['eq'])]; M['rival']=[D.a[i] if D.h[i]==e else D.h[i] for i,e in zip(M.i,M['eq'])]
M['tem']=D.tem[M.i].values; M['hn']=D.hn[M.i].values; M['an']=D.an[M.i].values; M['sp']=D.sp[M.i].values; M['bajas']=[S[D.id[i],e]['B5'] for i,e in zip(M.i,M['eq'])]; M['fecha']=D.dia[M.i].values
M['roto']=(M['min']<195)|(M.pj!=M.pts); print('cajas rotas',M.roto.sum(),'de',len(M)); print(M[['fecha','hn','an','sp','eq','bajas','min','nj','pj','pts','u','roto']].to_string())
print(M.groupby('roto').u.agg(['size','mean'])); print(M[~M.roto].groupby('fase').u.agg(['size','mean'])); print(M.groupby('tem').u.agg(['size','mean']))
# todas las cajas: cuántas rotas y qué pasa apostando contra el equipo de caja rota
