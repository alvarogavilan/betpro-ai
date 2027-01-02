import sys; sys.path.insert(0,'/home/user/ag_datos/ola5/ebasket/prog')
from madden_base import *
L=base(); Q=[r for r in L if len(r['hq'])>=4]; print(len(L),'marcador=resultado %.4f'%np.mean([(r['hs']>r['as_'])==bool(r['ga']) for r in Q]),'gana local %.3f'%np.mean([r['ga'] for r in L if r['t']<c(12,12)]))
R=[r for r in L if c(12,1)<=r['t']<c(12,12) and len(r['hq'])==4]; lg=lambda p:np.log(np.clip(p,.02,.98)/(1-np.clip(p,.02,.98))); X=np.array([[a-b for a,b in zip(r['hq'],r['aq'])] for r in R],float); pm=[medio(r,r['hora']-120) for r in R]
ho=[q(r['v'+s],r['hora']-120) for r in R for s in 'ab']; print(len(R),'con previo',sum(x is not None for x in pm),'horquilla previa',np.percentile([x[1]-x[0] for x in ho if x],[25,50,75,90]).round(3))
for m in range(0,27):
    i=[k for k in range(len(R)) if pm[k] is not None and medio(R[k],R[k]['hora']+60*m) is not None]; d=np.array([lg(medio(R[k],R[k]['hora']+60*m))-lg(pm[k]) for k in i]); Z=np.c_[np.ones(len(i)),X[i]]; w=np.linalg.lstsq(Z,d,rcond=None)[0]; r2=1-((d-Z@w)**2).sum()/((d-d.mean())**2).sum(); print(m,len(i),w[1:].round(3),'R2 %.2f'%r2,'acabados %.3f'%np.mean([r['fin']<r['hora']+60*m for r in R]),'horquilla med %.3f'%np.median([x[1]-x[0] for x in (q(r['va'],r['hora']+60*m) for r in R) if x]))
