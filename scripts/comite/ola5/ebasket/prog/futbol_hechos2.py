# Reloj y hechos, SOLO partidos hasta el 11/12 (el CIEGO no se toca). No calcula ganancias.
import io,contextlib,re,numpy as np
src=open('/home/user/ag_datos/ola5/ebasket/prog/faseb_futbol.py').read(); src=src[:src.index('# ---------- pruebas')]
with contextlib.redirect_stdout(io.StringIO()): exec(src)
L=[r for r in L if r['ep']<2]; R=[r for r in L if 'ht' in r and r.get('reloj')]; ft=lambda r:(r['ft'][0],r['ft'][1]); print('partidos',len(L),len(R),'goles 1.ª y 2.ª parte %.2f %.2f'%(np.mean([sum(r['ht']) for r in R]),np.mean([sum(r['ft'])-sum(r['ht']) for r in R])))
lg=lambda p:np.log(np.clip(p,.02,.98)/(1-np.clip(p,.02,.98)))
print('RELOJ (ENTRENO): peso de cada parte en el movimiento del precio'); 
for m in range(0,14):
    X=[];Y=[]
    for r in R:
        if r['ep'] or r['pm'] is None: continue
        x=medios(r,m,2)
        if x is None: continue
        a=r['ht'][0]-r['ht'][1]; b=r['ft'][0]-r['ft'][1]-a; X.append((1,a,b)); Y.append(lg(x[0]/(x[0]+x[2]))-lg(r['pm'][0]/(r['pm'][0]+r['pm'][2])))
    X=np.array(X,float);Y=np.array(Y); w=np.linalg.lstsq(X,Y,rcond=None)[0]; e=Y-X@w; print(m,len(Y),'1.ª %.3f 2.ª %.3f'%tuple(w[1:]),'R2 %.2f'%(1-e.var()/Y.var()))
print('\nCUOTA MÍNIMA según el marcador al descanso (ENTRENO / ELEGIR; cuota mínima con todo; prudente = límite inferior 95 %)')
H=np.array([r['ht'] for r in R]); y=np.array([r['y'] for r in R]); ep=np.array([r['ep'] for r in R]); hi=H.max(1); lo=H.min(1); l=np.where(H[:,0]>H[:,1],0,2)
def q3(n,m,ev):
    if m.sum()<150: return
    p=ev[m].mean(); s=(p*(1-p)/m.sum())**.5; print(f'{n:42s} {100*ev[m&(ep==0)].mean():5.1f}% / {100*ev[m&(ep==1)].mean():5.1f}%  n {m.sum():5d}  cuota mín. {1/p:.2f}  prudente {1/(p-1.64*s):.2f}')
for a,b in((0,0),(1,1),(2,2),(3,3)): m=(hi==a)&(lo==b); q3(f'{a}-{b}: empate',m,y==1)
for a,b in((1,0),(2,1),(3,2),(2,0),(3,1),(3,0)):
    m=(hi==a)&(lo==b); q3(f'{a}-{b}: gana el que va por delante',m,y==l); q3(f'{a}-{b}: empate',m,y==1); q3(f'{a}-{b}: remonta el que pierde',m,y==2-l)
ij=np.array([r['ij'] or np.nan for r in R]); print('con índice de empate (cortes congelados):')
for n,m in(('índice bajo',ij<=cj[0]),('índice medio',(ij>cj[0])&(ij<=cj[1])),('índice alto',ij>cj[1]),('10 % más alto',ij>cj[2])): q3(f'empatados al descanso, {n}: empate',(hi==lo)&m,y==1); q3(f'uno arriba, {n}: empate',(hi-lo==1)&m,y==1)
print('\n¿EL PRECIO RECOGE QUE EL EMPATE DEPENDE DEL JUGADOR? (precio medio del empate 6 min antes)')
from scipy.optimize import minimize
Q=[r for r in L if r['pm'] is not None and r['ij']]
for e,n in((0,'ENTRENO'),(1,'ELEGIR')):
    Z=[r for r in Q if r['ep']==e]; p=np.array([r['pm'][1] for r in Z]); i=np.array([r['ij'] for r in Z]); t=np.array([r['y']==1 for r in Z]); d=np.array([int((r['t']-18000)//86400) for r in Z]); hz=np.array([(lambda v:v[1]-v[0])(vela(r,1,-PRE)) for r in Z])
    print(n,len(Z),'corr(precio,índice) %.2f'%np.corrcoef(p,i)[0,1],'horquilla mediana del empate %.3f'%np.median(hz))
    for nm,m in(('bajo',i<=cj[0]),('medio',(i>cj[0])&(i<=cj[1])),('alto',i>cj[1]),('10 % alto',i>cj[2])):
        u=t[m]-p[m]; c=np.bincount(d[m]-d.min(),u-u.mean()); print(f'   índice {nm:10s} n {m.sum():5d} precio {100*p[m].mean():.1f}% real {100*t[m].mean():.1f}% diferencia {100*u.mean():+.1f} z {u.sum()/np.sqrt((c**2).sum()):+.1f}')
    X=np.c_[np.ones(len(Z)),lg(p),np.log(i)]; f=lambda w:np.mean(np.logaddexp(0,-(2*t-1)*(X@w))); o=minimize(f,[0,1,0]); q=1/(1+np.exp(-X@o.x)); se=np.sqrt(np.diag(np.linalg.inv((X*(q*(1-q))[:,None]).T@X))); print('   peso del precio %.2f (z %.1f) · peso añadido del índice %.2f (z %.1f)'%(o.x[1],o.x[1]/se[1],o.x[2],o.x[2]/se[2]))
