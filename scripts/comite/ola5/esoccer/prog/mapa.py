import sys;sys.path.insert(0,'/home/user/ag_datos/ola5/esoccer/prog')
from base5 import *
print('partidos',ok.sum(),'k',round(k,3),'factores M1',{a:round(b,2) for a,b in fac.items()})
print('media 2ª real/M0 por año',{int(v):(round(S[ok&(y==v)].sum()/ok[y==v].sum(),2),round(L0[ok&(y==v)].sum()/ok[y==v].sum(),2)) for v in range(2022,2027)})
# orientar: lado A = quien va ganando; si empate, el más fuerte
sw=(H[:,1]>H[:,0])|((H[:,0]==H[:,1])&(L0[:,1]>L0[:,0]))
def ori(x): x=x.copy();x[sw]=x[sw][:,::-1];return x
h,s,l0,l1=ori(H),ori(S).astype(int),ori(L0),ori(L1);s=np.minimum(s,G-1)
I,J=np.meshgrid(K,K,indexing='ij');dias=pd.factorize(m.dia)[0]
def mercados(a,b):
    d=a-b;o={'X final':I+d==J,'gana el que va por delante/fuerte':I+d>J,'gana el que va por detrás/débil':I+d<J,'no pierde A':I+d>=J,'no pierde B':I+d<=J,
     '2ªp X':I==J,'2ªp gana A':I>J,'2ªp gana B':I<J,'total impar':(I+J+a+b)%2==1,'total par':(I+J+a+b)%2==0,'marcan los dos en 2ª':(I>0)&(J>0),'no marcan los dos en 2ª':(I==0)|(J==0)}
    for c in (.5,1.5,2.5,3.5,4.5,5.5): o[f'2ªp más {c}']=I+J>c;o[f'2ªp menos {c}']=I+J<c
    for c in (.5,1.5,2.5): o[f'A más {c} 2ª']=I>c;o[f'A menos {c} 2ª']=I<c;o[f'B más {c} 2ª']=J>c;o[f'B menos {c} 2ª']=J<c
    for c in (1,2): o[f'A gana por >{c}']=I+d-J>c;o[f'A no gana por >{c}']=I+d-J<=c
    if d==0: o['B gana por >1']=J-I>1
    for i in range(4):
        for j in range(4): o[f'2ªp exacto {i}-{j}']=(I==i)&(J==j)
    return o
R=[];rng=np.random.default_rng(1);sem=pd.factorize(m.date.str[:7])[0]
# control: 2.ª parte cambiada entre partidos del mismo mes, mismo previsto parecido y orientación por fuerza
def evalua(s,tag):
    R=[]
    for a in range(0,7):
        for b in range(0,a+1):
            q=ok&(h[:,0]==a)&(h[:,1]==b)
            if (q&(fa==0)).sum()<300 or (q&(fa==1)).sum()<100: continue
            P0=rejilla(l0[q]);P1=rejilla(l1[q]);sq=s[q];fq=fa[q];yq=y[q];dq=dias[q]
            for nom,M in mercados(a,b).items():
                p0=P0[:,M].sum(1);p1=P1[:,M].sum(1);e=M[sq[:,0],sq[:,1]].astype(float);v=(p0>.05)&(p0<.93)
                r=dict(desc=f'{a}-{b}',merc=nom)
                for f in range(3):
                    w=v&(fq==f);nn=w.sum();r[f'n{f}']=nn
                    if nn<50: r[f'x{f}']=np.nan;continue
                    g=e[w]/p0[w]*.92-1;me=g.mean();c=np.bincount(dq[w],g-me);r[f'x{f}']=(me+1)/.92;r[f'z{f}']=me*nn/np.sqrt((c**2).sum());r[f'real{f}']=e[w].mean();r[f'p{f}']=p0[w].mean();r[f'm{f}']=p1[w].mean()
                R.append(r)
    return pd.DataFrame(R)
T=evalua(s,'real');T.to_pickle('/home/user/ag_datos/ola5/esoccer/datos/T.pkl')
def pasa(T): return (T.n0>=300)&(T.n1>=100)&(T.x0*.92>1.03)&(T.x1*.92>1.03)&(T.z0>=1)&(T.z1>=1)
p=T[pasa(T)].copy();print('variantes',len(T),'pasan a ciego',len(p))
p['firme']=(p.x2*.92>1.03)
c=['desc','merc','n2','x0','x1','x2','z2','real2','p2','m2'];print(p.sort_values('z2',ascending=False)[c].round(3).head(45).to_string(index=False))
print('ciego >1,03:',p.firme.sum(),' z2>=3.3:',(p.z2>=3.3).sum())
# azar barajado (20): permutar la 2.ª parte dentro de año-mes × decil de total previsto × decil de ventaja
def baraja():
    tp=pd.qcut(l0.sum(1),20,labels=False);vt=pd.qcut(L0[:,0]/L0.sum(1),20,labels=False);key=pd.factorize(pd.Series(sem*1000+tp*25+vt).where(ok,-1))[0]
    o1=np.argsort(key,kind='stable');o2=np.lexsort((rng.random(len(key)),key));ss=np.minimum(S,G-1).astype(int);x=ss.copy();x[o1]=ss[o2];x[sw]=x[sw][:,::-1];return x
cu=[]
for _ in range(20):
    t=evalua(baraja(),'');b=t[pasa(t)];cu.append((len(b),(b.x2*.92>1.03).sum(),(b.z2>=3.3).sum()))
print('azar barajado: pasan, ciego>1,03, z>=3,3 (media)',np.mean(cu,0).round(1),'máx',np.max(cu,0))
