import pandas as pd,numpy as np,math
from b_sets import setp,match
D=pd.read_pickle('/home/user/ag_datos/ola5/mesa/b.pkl'); D=D[D.nn>=5].reset_index(drop=True); E0=D.ep==0
G=np.arange(340,661,4); lg=np.log(G/(1000-G)); SW=np.array([setp(int(g))[0].sum() for g in G]); M=[match(int(g)) for g in G]; MW=np.array([m[0] for m in M]); NS=np.array([m[1] for m in M]); TP=np.array([m[2] for m in M]); TS=np.array([setp(int(g))[0]+setp(int(g))[1] for g in G])
ld=[(np.log(s),np.log(1-s)) for s in [SW]]; lw,ll=ld[0]
pa,pb=D.pa.values,D.pb.values
mu0=np.log(D.pi/(1000-D.pi)).values
# verosimilitud exacta punto a punto (sin combinatoria): p^pa (1-p)^pb
LP=np.outer(pa,np.log(G/1000))+np.outer(pb,np.log(1-G/1000))
def prior(mu,tau): z=-(lg[None,:]-mu[:,None])**2/2/tau**2; z=np.exp(z-z.max(1,keepdims=True)); return z/z.sum(1,keepdims=True)
best=None
for s in (.6,.8,1,1.2):
    for tau in (.03,.05,.07,.09,.11,.13,.16):
        pr=prior(s*mu0[E0],tau); x=LP[E0]; m=x.max(1,keepdims=True); v=(np.log((np.exp(x-m)*pr).sum(1))+m[:,0]).sum()
        if best is None or v>best[0]: best=(v,s,tau)
print('mezcla: escala',best[1],'tau',best[2]); s,tau=best[1:]
PR=prior(s*mu0,tau); print('logloss ganador mezcla',[round(-(np.log(np.where(D.y,PR@MW,1-PR@MW))[D.ep==e]).mean(),4) for e in (0,1,2)])
# casa: precio perfecto posible = mezcla con pi=PR@MW invertida a p constante
piM=PR@MW; house=np.array([int(round(x)) for x in np.interp(piM,MW,G)]); HN=np.array([match(int(h))[1] for h in house]); HT=np.array([match(int(h))[2] for h in house]); HS=np.array([setp(int(h))[0]+setp(int(h))[1] for h in house])
MNS=PR@NS; MT=PR@TP; MS=PR@TS
tot=pa+pb; s1=D.s.map(lambda s:sum(s[0])).values
def fila(n,y,h,m,k=None):
    k=np.ones(len(y),bool) if k is None else k; r=[]
    for e in (0,1,2): q=k&(D.ep.values==e); r.append(f'{y[q].mean():.3f} (z {(y[q]-h[q]).sum()/np.sqrt((h[q]*(1-h[q])).sum()):+.1f})')
    d=(y-h)[k]; print(f'{n:34s} n {k.sum():6d} real {y[k].mean():.3f} fórmula {h[k].mean():.3f} mezcla {m[k].mean():.3f} z_f {d.sum()/np.sqrt((h*(1-h))[k].sum()):+.1f} z_m {(y-m)[k].sum()/np.sqrt((m*(1-m))[k].sum()):+.1f} | '+' '.join(r)+f' | cuota mín {1/y[k].mean():.2f}/{1/(1-y[k].mean()):.2f}')
na=D.na.values
print('--- B1-B3 todas las ligas'); 
for z in (3,4,5): fila(f'{z} sets',(na==z)*1.,HN[:,z],MNS[:,z])
for L in (69.5,72.5,74.5,75.5,76.5,79.5,85.5,95.5): fila(f'más de {L} puntos',(tot>L)*1.,HT[:,int(L)+1:].sum(1),MT[:,int(L)+1:].sum(1))
for L in (16.5,17.5,18.5,19.5,21.5): fila(f'1.er set más de {L}',(s1>L)*1.,HS[:,int(L)+1:].sum(1),MS[:,int(L)+1:].sum(1))
print('--- por liga')
for l in D.lig.unique():
    k=(D.lig==l).values
    for z in (3,5): fila(f'{l[:14]} {z} sets',(na==z)*1.,HN[:,z],MNS[:,z],k)
    fila(f'{l[:14]} >75.5',(tot>75.5)*1.,HT[:,76:].sum(1),MT[:,76:].sum(1),k); fila(f'{l[:14]} 1er set >18.5',(s1>18.5)*1.,HS[:,19:].sum(1),MS[:,19:].sum(1),k)
print('--- favorito >60 %'); k=np.abs(piM-.5)>.1
for z in (3,5): fila(f'{z} sets',(na==z)*1.,HN[:,z],MNS[:,z],k)
fila('>75.5',(tot>75.5)*1.,HT[:,76:].sum(1),MT[:,76:].sum(1),k)
# B4-B6: set siguiente con posterior exacto
rows=[]
for i,(S,mu) in enumerate(zip(D.s,s*mu0)):
    A=B=x=y=0; lp=np.log(PR[i]+1e-300)
    for j,(u,v) in enumerate(S):
        if j:
            q=np.exp(lp-lp.max()); q/=q.sum(); pn=q@SW; rows.append((i,D.ep[i],D.d[i],D.lig[i],j,x,y,A-B,S[j-1][0]-S[j-1][1],pn,int(u>v),q@MW if 0 else 0,int(u+v>18.5),1-(q@TS)[:19].sum(),abs(S[0][0]-S[0][1])))
        lp=lp+u*np.log(G/1000)+v*np.log(1-G/1000); A+=u;B+=v; x+=u>v;y+=v>u
Q=pd.DataFrame(rows,columns='i ep d lig j x y difp ult pn w _ ov pov m1'.split()); Q.to_pickle('/home/user/ag_datos/ola5/mesa/q.pkl')
# orientar desde el ganador del último set
sg=np.sign(Q.ult); Q['wu']=np.where(sg>0,Q.w,1-Q.w); Q['pu']=np.where(sg>0,Q.pn,1-Q.pn); Q['mar']=Q.ult.abs(); Q['lead']=np.where(sg>0,Q.x-Q.y,Q.y-Q.x); Q['dp']=Q.difp*sg
def f2(n,k,c='wu',h='pu'):
    q=Q[k]; 
    if len(q)<100: return
    z=lambda q:(q[c]-q[h]).sum()/np.sqrt((q[h]*(1-q[h])).sum()); print(f'{n:44s} n {len(q):6d} real {q[c].mean():.3f} modelo {q[h].mean():.3f} z {z(q):+.1f} | '+' '.join(f'{z(q[q.ep==e]):+.1f}' for e in (0,1,2)))
print('--- B4 el ganador del último set gana el siguiente'); f2('todos',Q.j>0)
for a,b in ((2,2),(3,3),(4,6),(7,11)): f2(f'ganó el set por {a}-{b}',Q.mar.between(a,b))
print('--- B5 marcador (visto desde el ganador del último set)')
for n,k in (('1-0',(Q.j==1)),('1-1',(Q.j==2)&(Q.lead==0)),('2-0',(Q.j==2)&(Q.lead==2)),('2-1 acaba de ponerse por delante',(Q.j==3)&(Q.lead==1)),('1-2 acaba de recortar',(Q.j==3)&(Q.lead==-1)),('2-2 acaba de igualar',(Q.j==4)),('2-2 y perdía 0-2',(Q.j==4)&False)): f2(n,k)
sq=Q[Q.j==4].copy(); ids=sq.i.values; s2=[D.s[i] for i in ids]; c02=np.array([ (s[0][0]>s[0][1])==(s[1][0]>s[1][1]) for s in s2]); Q['c02']=False; Q.loc[sq.index,'c02']=c02
f2('2-2 remontando un 0-2',(Q.j==4)&Q.c02); f2('2-2 sin remontada',(Q.j==4)&~Q.c02)
f2('2-2, ganó el 4.º y suma MÁS puntos',(Q.j==4)&(Q.dp>0)); f2('2-2, ganó el 4.º y suma MENOS puntos',(Q.j==4)&(Q.dp<0)); f2('2-1/1-1 por delante en sets, menos puntos',(Q.lead>0)&(Q.dp<0))
print('--- 2-2 por liga'); 
for l in D.lig.unique(): f2(l,(Q.j==4)&(Q.lig==l)); f2(l+' tras ganar set (todos)',Q.lig==l)
print('--- siguiente set más de 18,5'); f2('todos',Q.j>0,'ov','pov'); f2('tras set ajustado (2)',Q.mar==2,'ov','pov'); f2('tras paliza (>=7)',Q.mar>=7,'ov','pov'); f2('5.º set',Q.j==4,'ov','pov'); f2('2-0 set 3',(Q.j==2)&(Q.lead.abs()==2),'ov','pov')
print('--- B7'); hh=(D.ha+D.hb).values; df=(D.ha-D.hb).values
for n,k in (('1.er partido de ambos',(hh==0)),('ambos 2+ jugados',(D.ha>=2).values&(D.hb>=2).values),('ambos 4+',(D.ha>=4).values&(D.hb>=4).values),('cruce repetido',D.cr.values>0)):
    fila(n+' 5 sets',(na==5)*1.,HN[:,5],MNS[:,5],k); fila(n+' >75.5',(tot>75.5)*1.,HT[:,76:].sum(1),MT[:,76:].sum(1),k)
k=df>=1; fila('gana el que ha jugado más hoy (a)',D.y.values*1.,piM,piM,k); k=df<=-1; fila('gana el que ha jugado más hoy (b)',1.-D.y.values,1-piM,1-piM,k)
