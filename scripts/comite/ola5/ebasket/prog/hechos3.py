# HECHOS con marcador por cuartos: tres épocas, sin cuota de totales
import sys; sys.path.insert(0,'/home/user/ag_datos/ola5/ebasket/prog')
from carga import *; from motor import *; import numpy as np
L,_=carga(); L=[r for r in L if len(r['hq'])>=4]; n=len(L); E=np.array([epoca(r['t']) for r in L]); W=np.arange(n)>600
Hq=np.array([r['hq'][:4] for r in L],float); Aq=np.array([r['aq'][:4] for r in L],float); T=Hq+Aq; M=Hq-Aq; reg=T.sum(1); ot=np.array([len(r['hq'])>4 for r in L]); y=np.array([r['ga'] for r in L]); pm=np.array([medio(r,r['t']-360) or np.nan for r in L])
print('puntos reglamentarios media/desv por época',[(round(reg[E==k].mean(),1),round(reg[E==k].std(),1)) for k in(0,1,2)])
# total previsto antes: ataque y defensa de cada jugador con memoria
at=collections.defaultdict(float); de=collections.defaultdict(float); mu=reg[:600].mean()/2; pr=np.zeros(n); pmg=np.zeros(n)
for i,r in enumerate(L):
    a,b=r['a'],r['b']; x=mu+at[a]+de[b]; z=mu+at[b]+de[a]; pr[i]=x+z; pmg[i]=x-z; u,v=Hq[i].sum()-x,Aq[i].sum()-z; k=.04
    at[a]+=k*u; de[b]+=k*u; at[b]+=k*v; de[a]+=k*v; mu+=.002*(u+v)
print('total: correlación previsto-real por época',[round(np.corrcoef(pr[W&(E==k)],reg[W&(E==k)])[0,1],3) for k in(0,1,2)],'error típico',[round((reg-pr)[W&(E==k)].std(),1) for k in(0,1,2)])
def ols(X,y): w,*_=np.linalg.lstsq(X,y,rcond=None); e=y-X@w; s=np.sqrt(np.diag(np.linalg.inv(X.T@X))*e.var()); return w,w/s
for nom,k in(('tras Q1',1),('al descanso',2),('tras Q3',3)):
    ya=T[:,:k].sum(1); des=ya-pr*k/4; rest=reg-ya-pr*(4-k)/4; o=[]
    for e in(0,1,2): m=W&(E==e); w,z=ols(np.c_[np.ones(m.sum()),des[m]],rest[m]); o.append(f'{w[1]:+.3f} (z {z[1]:+.1f}, base {w[0]:+.1f})')
    print(f'TOTAL {nom}: puntos de más en el resto por cada punto ya de más:',' | '.join(o))
    ya=M[:,:k].sum(1); des=ya-pmg*k/4; rest=M.sum(1)-ya-pmg*(4-k)/4; o=[]
    for e in(0,1,2): m=W&(E==e); w,z=ols(np.c_[np.ones(m.sum()),des[m]],rest[m]); o.append(f'{w[1]:+.3f} (z {z[1]:+.1f})')
    print(f'DIFERENCIA {nom}: ventaja extra en el resto por punto de ventaja inesperada:',' | '.join(o))
print('\nMás/Menos del resto contra «previsto + ya anotado» según el arranque (línea ajustada a la media de ENTRENO)')
for nom,k in(('Q1',1),('descanso',2)):
    des=T[:,:k].sum(1)-pr*k/4; rest=reg-T[:,:k].sum(1)-pr*(4-k)/4; b=np.median(rest[W&(E==0)]); c=np.quantile(des[W&(E==0)],[.1,.25,.75,.9])
    for lb,m in(('10 % más lento',des<=c[0]),('25 % más lento',des<=c[1]),('25 % más rápido',des>=c[2]),('10 % más rápido',des>=c[3])): print(nom,lb,[f'n {(W&m&(E==e)).sum()} más {100*(rest[W&m&(E==e)]>b).mean():.1f}%' for e in(0,1,2)])
print('\nProbabilidad de ganar del que va por delante'); 
for nom,k in(('Q1',1),('descanso',2),('tras Q3',3)):
    d=M[:,:k].sum(1)
    for lo,hi in((1,4),(5,8),(9,12),(13,99)):
        o=[]
        for f_,g in(('favorito previo',lambda s:np.where(s>0,pm,1-pm)>=.5),('no favorito',lambda s:np.where(s>0,pm,1-pm)<.5)):
            x=[]
            for es in((0,1),(2,)):
                m=np.isin(E,es)&(abs(d)>=lo)&(abs(d)<=hi)&~np.isnan(pm)&g(d); w=np.where(d>0,y,1-y)[m]; x.append(f'{100*w.mean():.1f}% ({len(w)})' if len(w) else '-')
            o.append(f'{f_}: antes {x[0]} · ciego {x[1]} → cuota mín. {1/np.where(d>0,y,1-y)[(abs(d)>=lo)&(abs(d)<=hi)&~np.isnan(pm)&g(d)].mean():.2f}')
        print(nom,f'por {lo}-{hi}',' || '.join(o))
print('\nPropensión por jugador: ¿se repite de la 1.ª a la 2.ª mitad? (corr; dispersión real/azar)')
half=np.arange(n)>n//2; lg=lambda p:1/(1+np.exp(-p)); dreg=abs(M.sum(1)); q1=M[:,0]; rem=(np.sign(M[:,:2].sum(1))*np.where(y==1,1,-1)<0)&(abs(M[:,:2].sum(1))>=4)
def rep(nm,v,base=None,signo=False,par=False,m0=None):
    v=v.astype(float)-(0 if base is None else base); g=collections.defaultdict(lambda:([],[]))
    for i in np.where(W if m0 is None else W&m0)[0]:
        for s,w in(((frozenset((L[i]['a'],L[i]['b'])),1),) if par else ((L[i]['a'],1),(L[i]['b'],-1 if signo else 1))): g[s][int(half[i])].append(w*v[i])
    mn=12 if par else 60; Q=[(np.mean(a),np.mean(b),np.std(a)/len(a)**.5) for a,b in g.values() if min(len(a),len(b))>=mn]; A,B,S=np.array(Q).T; print(f'{nm:44s} n {len(Q):3d} corr {np.corrcoef(A,B)[0,1]:+.2f}  dispersión/azar {A.std()/S.mean():.2f}')
    return sorted(((round(np.mean(a),3),round(np.mean(b),3),str(s)) for s,(a,b) in g.items() if min(len(a),len(b))>=mn))
rep('ritmo (total de puntos)',reg); z=rep('ritmo no previsto (real − previsto)',reg-pr); rep('prórroga',ot); rep('final a ≤ 5 puntos',dreg<=5); rep('remontada (perdía por 4+ al descanso)',rem)
rep('dominio del Q1 frente a su diferencia final',M[:,0]-M.sum(1)/4,signo=True); rep('último cuarto frente a su diferencia',M[:,3]-M.sum(1)/4,signo=True); rep('puntos en el Q4 frente a la media',T[:,3]-reg/4)
rep('pareja: ritmo no previsto',reg-pr,par=True); rep('pareja: final a ≤ 5',dreg<=5,par=True); rep('pareja: prórroga',ot,par=True)
