# intento de tumbar D1≥9 (única que pasó). Después de abrir el CIEGO: todo esto es descriptivo.
import sys; sys.path.insert(0,'/home/user/ag_datos/ola5/ebasket/prog')
from carga import *; from motor import *; import numpy as np
L,_=carga(); rng=np.random.default_rng(1)
for r in L: r['pm']=medio(r,r['t']-360)
def sel(r,u=9,m=7,k=1):
    if len(r['hq'])<4 or r['pm'] is None: return None
    d=sum(r['hq'][:k])-sum(r['aq'][:k]); x=medio(r,r['t']+60*m)
    return None if abs(d)<u or x is None or (x-r['pm'])*d<=0 else ('a' if d>0 else 'b')
def apu(u=9,m=7,k=1,ret=0,cent=0.,hz=.10):
    o=[]
    for i,r in enumerate(L):
        s=sel(r,u,m,k)
        if not s: continue
        y=compra(r,s,r['t']+60*(m+ret),1,hz)
        if y:
            p=y[2]+cent
            if p>=.99: continue
            co=p+.07*p*(1-p); o.append((int(y[0]>-y[1]+.5)-co,co,p,r['t'],i,s))
    return o
def f(n,B): x=resumen([b[:4] for b in B]); w=np.mean([b[0]+b[1] for b in B]) if B else 0; print(f'{n:34s} n {x[0]:4d} ROI {x[1]:+6.1f}% z {x[2]:+5.2f} precio {x[3]:.3f} gana {100*w:.1f}% cuota mínima {1/w if w else 0:.3f}')
B=apu(); f('todo',B)
for e,n in enumerate(('ENTRENO','ELEGIR','CIEGO')): f(n,[b for b in B if epoca(b[3])==e])
for m in(10,11,12): f(f'mes {m}',[b for b in B if datetime.datetime.fromtimestamp(b[3],NY).month==m])
for z in(1,2): f(f'{z} vela(s) más tarde',apu(ret=z)); f(f'{z} céntimo(s) peor',apu(cent=z/100))
for z in(8,9): f(f'señal en el min {z}',apu(m=z))
f('señal en el min 6',apu(m=6))
d=collections.defaultdict(float); [d.__setitem__(int((b[3]-18000)//86400),d[int((b[3]-18000)//86400)]+b[0]) for b in B]; x=sorted(d,key=d.get)[-5:]; f('sin los 5 mejores días',[b for b in B if int((b[3]-18000)//86400) not in x])
j=collections.defaultdict(float)
for b in B: j[L[b[4]][b[5]]]+=b[0]
x=sorted(j,key=j.get)[-3:]; f(f'sin {x}',[b for b in B if L[b[4]][b[5]] not in x]); print('jugadores con beneficio',sum(v>0 for v in j.values()),'de',len(j))
# azar: precio justo = precio pagado medio; ¿ganar tantas es suerte?
P=np.array([b[2] for b in B]); C=np.array([b[1] for b in B]); W=sum(b[0]+b[1] for b in B); S=(rng.random((20000,len(P)))<P).sum(1); print('azar: si el vendedor fuese el precio justo, p =',(S>=W).mean(),'; para cubrir también la comisión, p =',((rng.random((20000,len(P)))<C).sum(1)>=W).mean())
