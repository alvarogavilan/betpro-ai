# ¿en qué minuto se sabe cada cuarto? Solo ENTRENO, solo precio y marcador; no mira ganancias
import sys; sys.path.insert(0,'/home/user/ag_datos/ola5/ebasket/prog')
from carga import *; from motor import *
L,_=carga(); R=[r for r in L if epoca(r['t'])==0 and len(r['hq'])==4 and len(r['aq'])==4]; lg=lambda p:np.log(np.clip(p,.02,.98)/(1-np.clip(p,.02,.98)))
X=np.array([[a-b for a,b in zip(r['hq'],r['aq'])] for r in R],float); pm=[medio(r,r['t']-360) for r in R]; su=np.array([(medio(r,r['t']-360) or 0) for r in R])
s=[sum(q(r['v'+k],r['t']-360)[j] for k in 'ab') for r in R for j in(1,) if q(r['va'],r['t']-360) and q(r['vb'],r['t']-360)]; print('suma de los dos vendedores antes: media %.3f'%np.mean(s),np.percentile(s,[5,50,95]).round(3))
print('min: peso de cada cuarto (por punto) en el movimiento del precio · sube el que gana Q1 por 9+, el que gana la 1.ª parte por 12+')
for m in range(0,28):
    i=[k for k in range(len(R)) if pm[k] is not None and R[k]['fin'] and medio(R[k],R[k]['t']+60*m) is not None]; d=np.array([lg(medio(R[k],R[k]['t']+60*m))-lg(pm[k]) for k in i]); Z=np.c_[np.ones(len(i)),X[i]]; w=np.linalg.lstsq(Z,d,rcond=None)[0]; r2=1-((d-Z@w)**2).sum()/((d-d.mean())**2).sum() if d.std()>0 else 0
    f=lambda c,u:np.mean(np.sign(c[abs(c)>=u])*d[abs(c)>=u]>0); print(m,len(i),w[1:].round(3),'R2 %.2f'%r2,'%.3f %.3f'%(f(X[i,0],9),f(X[i,0]+X[i,1],12)),'acabados %.3f'%np.mean([r['fin']<r['t']+60*m for r in R]))
