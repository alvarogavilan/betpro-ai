import pandas as pd,numpy as np
D=pd.read_pickle('/home/user/ag_datos/ola5/mesa/b.pkl'); R=[]
for d,l,e,s,nh in zip(D.d,D.lig,D.ep,D.s,D.ha+D.hb):
    if len(s)<4: continue
    w=[int(x>y) for x,y in s]
    for L in (1,0):                      # L = quién va 2-1
        if sum(z==L for z in w[:3])==2:
            p=''.join('1' if z==L else '0' for z in w[:3]); u=lambda k:(s[k][0]-s[k][1])*(1 if L else -1)
            R.append((d,l,e,p,int(w[3]==L),int((sum(z==L for z in w))==3),-u(2),u(0)+u(1),sum(u(k) for k in range(3)),w[4]==L if len(s)==5 else np.nan,nh))
Q=pd.DataFrame(R,columns='d lig ep p g4 gp m3 l12 dif g5 nh'.split()); print(len(Q)); A=Q.p=='110'
def f(n,k):
    a,b=Q[k&A],Q[k&~A]; z=lambda c:(a[c].mean()-b[c].mean())/np.sqrt(a[c].var()/len(a)+b[c].var()/len(b)); print(f'{n:18s} venía de 2-0: n {len(a):5d} gana 4.º {a.g4.mean():.3f} partido {a.gp.mean():.3f} | 2-1 de otra forma: n {len(b):5d} {b.g4.mean():.3f} {b.gp.mean():.3f} | z 4.º {z("g4"):+.1f} partido {z("gp"):+.1f} | 5.º {a.g5.astype(float).mean():.3f}/{b.g5.astype(float).mean():.3f}')
T=pd.Series(True,Q.index); f('todo',T)
for e in (0,1,2): f(f'época {e}',Q.ep==e)
for l in Q.lig.unique(): f(l,Q.lig==l)
for l in ('TT Elite Series','Setka Cup','TT Cup'):
    for e in (0,1,2): f(l[:10]+f' ép {e}',(Q.lig==l)&(Q.ep==e))
for a,b in ((2,2),(3,5),(6,11)): x=Q[A&Q.m3.between(a,b)]; print(f'3.º perdido por {a}-{b}: n {len(x)} gana 4.º {x.g4.mean():.3f}')
for a,b in ((-30,2),(3,6),(7,12),(13,40)): f(f'puntos +{a}..{b}',Q.dif.between(a,b))
f('inicio sesión',Q.nh<=2); f('sesión avanzada',Q.nh>=6)
g=Q.assign(A=A).groupby(['d','A']).g4.mean().unstack(); x=g[True]-g[False]; print('por día: media',x.mean().round(3),'t',round(x.mean()/x.std()*len(x)**.5,1),'días +',(x>0).sum(),'de',len(x))
