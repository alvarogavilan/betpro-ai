"""Parte B. ¿La 2.ª parte se aparta de un Poisson con la fuerza de los jugadores según el marcador al descanso?"""
import numpy as np,pandas as pd
from scipy.stats import poisson
D='/home/user/ag_datos/esoccer/'; m=pd.read_pickle(D+'m.pkl').sort_values(['date','id']).reset_index(drop=True)
m['h']=m.player1_nick.str.lower(); m['a']=m.player2_nick.str.lower(); H=m[['ht_p1','ht_p2']].values.astype(float); F=m[['ft_p1','ft_p2']].values.astype(float); S=F-H
# fuerza móvil: ataque y defensa por jugador (goles por parte), media exponencial de ~80 partidos, y nivel general
W=1/80; A,Df={},{}; g=1.17; L=np.zeros((len(m),2)); N=np.zeros(len(m)); 
for i,(h,a) in enumerate(zip(m.h,m.a)):
    ah,dh,nh=A.get(h,(1.,1.,0)); aa,da,na=A.get(a,(1.,1.,0)); l1,l2=g*ah*da,g*aa*dh; L[i]=l1,l2; N[i]=min(nh,na); x,y=F[i]/2
    wh,wa=max(W,1/(nh+10)),max(W,1/(na+10)); A[h]=(ah+wh*(x/(g*da)-ah),dh+wh*(y/(g*aa)-dh),nh+1); A[a]=(aa+wa*(y/(g*dh)-aa),da+wa*(x/(g*ah)-da),na+1); g+=(.5*(x+y)-g)/2000
y=m.date.str[:4].astype(int).values; fa=np.where(y<=2024,0,np.where(y==2025,1,2)); ok=N>=30
# calibración de la 2.ª parte en ENTRENO: factor único
k=S[ok&(fa==0)].sum()/L[ok&(fa==0)].sum(); print('partidos',ok.sum(),'factor 2.ª parte',round(k,3),'1.ª',round(H[ok&(fa==0)].sum()/L[ok&(fa==0)].sum(),3)); L2=L*k
fav=L2[:,0]>=L2[:,1]; dif=np.where(fav,H[:,0]-H[:,1],H[:,1]-H[:,0]); tot=H.sum(1); s2=S.sum(1); mu=L2.sum(1)
def fila(n,w,real,esp):
    o=[]
    for f in range(3):
        q=w&ok&(fa==f); r=real[q]-esp[q]; o.append(f'{q.sum():6d} {100*esp[q].mean():5.1f} {100*r.mean():+5.1f} (z {r.mean()/(r.std()/np.sqrt(max(q.sum(),2))):+.1f})')
    print(f'{n:34s}',' | '.join(o))
Lm=np.floor(mu)+.5; over=(s2>Lm).astype(float); po=poisson.sf(np.floor(mu),mu)
print('\nMÁS goles en la 2.ª parte (línea = media ±,5): n, prob. esperada, desviación en puntos')
for t in range(0,7): fila(f'{t} goles al descanso',tot==t,over,po)
fila('7 o más goles',tot>=7,over,po)
for x in range(-4,5): fila(f'favorito {x:+d} al descanso',dif==x,over,po)
rt=tot-mu
for lo,hi in ((-9,-2),(-2,-1),(-1,0),(0,1),(1,2),(2,3),(3,20)): fila(f'1.ª parte {lo}..{hi} goles sobre lo normal',(rt>=lo)&(rt<hi),over,po)
# ganador al final y empate
K=np.arange(13); pm=lambda l:poisson.pmf(K[None],l[:,None]); P=np.einsum('ni,nj->nij',pm(np.where(fav,L2[:,0],L2[:,1])),pm(np.where(fav,L2[:,1],L2[:,0]))); dd=K[:,None]-K[None]
fd=np.where(fav,F[:,0]-F[:,1],F[:,1]-F[:,0]); pw=np.zeros(len(m)); pd_=pw.copy()
for x in range(-12,13):
    w=dif==x; pw[w]=P[w][:,dd+x>0].sum(1); pd_[w]=P[w][:,dd+x==0].sum(1)
print('\nGana el FAVORITO'); [fila(f'favorito {x:+d} al descanso',dif==x,(fd>0)*1.,pw) for x in range(-3,4)]
print('\nEMPATE'); [fila(f'favorito {x:+d} al descanso',dif==x,(fd==0)*1.,pd_) for x in range(-3,4)]
print('\nMARCA en la 2.ª parte'); q=np.where(fav,S[:,0],S[:,1]); lq=np.where(fav,L2[:,0],L2[:,1]); u=np.where(fav,S[:,1],S[:,0]); lu=np.where(fav,L2[:,1],L2[:,0])
for x in range(-3,4): fila(f'favorito, {x:+d}',dif==x,(q>0)*1.,1-np.exp(-lq)); fila(f'no favorito, favorito {x:+d}',dif==x,(u>0)*1.,1-np.exp(-lu))
btts=((S>0).all(1))*1.; fila('los dos marcan en la 2.ª',np.ones(len(m),bool),btts,(1-np.exp(-lq))*(1-np.exp(-lu)))
print('varianza/media 2.ª parte',(s2-mu)[ok].var()/mu[ok].mean())
