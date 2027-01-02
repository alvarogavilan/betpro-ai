"""Medidas: pendiente de (final − línea viva) contra E por liga y momento, y qué sería jugable en Bet365 a 1,83 con la línea igual, ½ y 1 punto peor. Error agrupado por día."""
import sys,numpy as np,pandas as pd; sys.dont_write_bytecode=True; sys.path.insert(0,'/home/user/ag_datos/ola6/vivo_ligas/prog'); from examen import primera,precio,est,D
T=pd.read_parquet(D+'dat/T.parquet'); T['r']=T.fin-T.ml; T=T[T.ml.notna()]
def pend(x):
    X=np.c_[np.ones(len(x)),x.E]; y=x.r.clip(-45,45).values; I=np.linalg.inv(X.T@X); b=I@X.T@y; u=y-X@b; S=pd.DataFrame(X*u[:,None]).groupby(x.dia.values).sum().values; G=len(S); V=I@(S.T@S)@I*G/(G-1); return b[1],V[1,1]**.5
N=dict(m='masculino',w='femenino',wn='WNBA'); q=[]
print('PENDIENTE: puntos que se cumplen contra la línea viva por cada punto de E (0 = el mercado ya lo sabe; 1 = no lo mira)')
for l in('m','w','wn'):
    for m in (10,20,30): x=T[(T.liga==l)&(T.m==m)]; b,s=pend(x); q.append((l,b,s)); print(f'  {N[l]:10s} min {m} n {len(x):5d}  {b:+.2f} ± {s:.2f}   (sesgo de la línea {x.r.mean():+.2f} ± {x.r.std()/len(x)**.5:.2f})')
    x=T[T.liga==l]; b,s=pend(x); print(f'  {N[l]:10s} TODOS  n {len(x):5d}  {b:+.2f} ± {s:.2f}')
b,s=pend(T); print(f'  LAS TRES   TODOS  n {len(T)}  {b:+.2f} ± {s:.2f}')
R=primera(T); base=T[T.s==0]
def b365(x,peor,c=1.83): d=(x.fin-x.ml)*x.s-peor; return np.where(d.abs()<.25,0,np.where(d>0,c-1,-1.))
print('\nBET365: misma apuesta a cuota 1,83 contra la línea viva de Kalshi al 50 % (redondeada a medio punto en la realidad)')
for n,x in [(N[l],R[R.liga==l]) for l in N]+[('las tres',R),('masc. Más',R[(R.liga=='m')&(R.s>0)]),('masc. Menos',R[(R.liga=='m')&(R.s<0)])]+[(f'masc. min {m}',R[(R.liga=='m')&(R.m==m)]) for m in(10,20,30)]:
    d=(x.r*x.s).clip(-45,45); print(f'  {n:14s} n {len(x):5d} puntos a favor {d.mean():+.2f} ± {d.std()/len(d)**.5:.2f} (esperados por E {x.E.abs().mean():.2f}) · '+' | '.join(f'{t} {est(b365(x,p),x.dia.values)[1]:+.1f}% z {est(b365(x,p),x.dia.values)[2]:+.2f}' for t,p in(('igual',0),('½ peor',.5),('1 peor',1.))))
print('\nMASCULINO frente a las reglas activas'); M=R[R.liga=='m']
for n,x in (('la regla del trío ya daría Menos (trío ≤ −1,12)',M[M.activa]),('  de ellas, esta idea dice Menos',M[M.activa&(M.s<0)]),('  de ellas, esta idea dice Más',M[M.activa&(M.s>0)]),('la regla del descanso ya avisa (A2)',M[M.desc]),('ninguna de las dos: apuestas nuevas',M[~M.activa&~M.desc]),('  nuevas → Más',M[~M.activa&~M.desc&(M.s>0)]),('  nuevas → Menos',M[~M.activa&~M.desc&(M.s<0)])): r=est(x.u.values,x.dia.values); print(f'  {n:50s} n {r[0]:5d} ROI {r[1]:+.1f}% z {r[2]:+.2f}')
print('\nROBUSTEZ'); 
for l in('m','w','wn'):
    x=R[R.liga==l]; print(' ',N[l],{t:tuple(round(v,2) for v in est(g.u.values,g.dia.values)) for t,g in x.groupby(x.dia.str[:7])}, 'comprando ≥210 s',tuple(round(v,2) for v in (lambda z:est(z.u.values,z.dia.values))(primera(T[T.liga==l],c='3'))))
    o=T[T.liga==l].sort_values(['id','m']).drop_duplicates('id'); print('    sin elegir: Más',tuple(round(v,2) for v in est((lambda p:np.where(np.isnan(p),np.nan,np.where(o.y,1/(p+.07*p*(1-p))-1,-1.)))(precio(o,pd.Series(1,o.index))),o.dia.values)),'Menos',tuple(round(v,2) for v in est((lambda p:np.where(np.isnan(p),np.nan,np.where(~o.y.astype(bool),1/(p+.07*p*(1-p))-1,-1.)))(precio(o,pd.Series(-1,o.index))),o.dia.values)))
