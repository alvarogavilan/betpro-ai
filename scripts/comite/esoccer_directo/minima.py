"""Empatado al descanso → empate final, según los goles que se esperan (línea del partido). Regla de cuota mínima y prueba fuera de muestra."""
import re,numpy as np,pandas as pd
from scipy.stats import poisson,skellam
src=open('descanso.py').read().split("print('\\nMÁS goles")[0]; exec(src)   # fuerza móvil L (goles por parte), fases fa, ok
e=(F[:,0]==F[:,1]); t=H[:,0]==H[:,1]; part=2*L.sum(1); p0=skellam.pmf(0,L2[:,0],L2[:,1])
# ajuste logístico sencillo en 2022-25: logit(p)=a+b*logit(p0)
lg=lambda p:np.log(p/(1-p)); w=ok&t&(y<=2025); from scipy.optimize import minimize
nll=lambda v,w:-np.mean(np.where(e[w],np.log(1/(1+np.exp(-(v[0]+v[1]*lg(p0[w]))))),np.log(1-1/(1+np.exp(-(v[0]+v[1]*lg(p0[w])))))))
v=minimize(nll,[0,1],args=(w,)).x; p1=1/(1+np.exp(-(v[0]+v[1]*lg(p0)))); print('ajuste',v.round(3))
q=ok&t&(y==2026); print('2026 (no usado): real %.3f ajustado %.3f Poisson %.3f n %d'%(e[q].mean(),p1[q].mean(),p0[q].mean(),q.sum()))
T=pd.DataFrame(dict(g=part[q],e=e[q],p=p1[q],p0=p0[q],dif=abs(L[q,0]-L[q,1]),m=m.date.str[:7][q]))
b=pd.cut(T.g,[0,3.5,4.5,5,5.5,6,6.5,7.5,20]); r=T.groupby(b,observed=True).agg(n=('e','size'),real=('e','mean'),ajuste=('p','mean'),poisson=('p0','mean')); r['cuota_justa']=1/r.real; r['minima_5%']=1.05/r.real; print(r.round(3).to_string())
print(T.groupby('m').agg(n=('e','size'),real=('e','mean'),aj=('p','mean')).round(3).T.to_string())
