import numpy as np,collections,datetime,zoneinfo
NY=zoneinfo.ZoneInfo('America/New_York')
def c(m,d): return datetime.datetime(2026,m,d,0,tzinfo=NY).timestamp()
C1,C2=c(11,16),c(12,12)
def epoca(t): return 0 if t<C1 else 1 if t<C2 else 2
def q(v,t):
    """(comprador, vendedor) conocidos en t: última vela CERRADA"""
    if v is None or not len(v): return None
    k=np.searchsorted(v[:,0],t+.5)-1
    if k<0 or not np.isfinite(v[k,1:3]).all(): return None
    return v[k,1],v[k,2]
def medio(r,t):
    x,y=q(r['va'],t),q(r['vb'],t)
    if not x or not y: return None
    a,b=sum(x)/2,sum(y)/2
    return a/(a+b) if a+b>0 else None
def compra(r,s,t,espera=1,hz=.10):
    """señal conocida en t → primera vela POSTERIOR con volumen y las dos puntas, como mucho «espera» minutos después; se paga el vendedor al cierre"""
    v=r['v'+s]
    if v is None: return None
    for k in range(int(np.searchsorted(v[:,0],t+30)),len(v)):
        if v[k,0]>t+60*espera+1: return None
        b,a=v[k,1],v[k,2]
        if v[k,6]>0 and np.isfinite(a) and np.isfinite(b) and 0<a-b<=hz+1e-9:
            if not .05<=a<=.95: return None
            co=a+.07*a*(1-a); g=r['ga'] if s=='a' else 1-r['ga']; return g-co,co,a
        if espera==1: return None
    return None
def resumen(B):
    """B: lista (ganancia, coste, precio, hora)"""
    if len(B)<2: return len(B),0.,0.,0.
    G=np.array([b[0] for b in B]); K=np.array([b[1] for b in B]); d=np.array([int((b[3]-5*3600)//86400) for b in B]); roi=G.sum()/K.sum(); u=G-roi*K
    e=np.array([(G[d==x]).sum() for x in np.unique(d)]); f=np.array([(K[d==x]).sum() for x in np.unique(d)]); se=np.sqrt(((e-roi*f)**2).sum()*len(f)/max(len(f)-1,1))/K.sum()
    return len(B),100*roi,roi/se if se else 0,np.mean([b[2] for b in B])
RES=[]
def prueba(nom,L,elige,ver=True,minimo=60):
    """elige(i,r) → (lado, hora de la señal) o None. El ciego solo se calcula si pasa."""
    E=[[],[],[]]
    for i,r in enumerate(L):
        x=elige(i,r)
        if not x: continue
        y=compra(r,*x,espera=5 if x[1]<r['t'] else 1)
        if y: E[epoca(r['t'])].append((*y,x[1]))
    R=[resumen(E[0]),resumen(E[1])]; pasa=all(x[0]>=minimo and x[1]>0 and x[2]>=1 for x in R)
    print(f'{nom:58s}',' | '.join(f'n {x[0]:5d} {x[1]:+6.1f}% z{x[2]:+5.2f} p{x[3]:.2f}' for x in R),'<<< PASA' if pasa else '',flush=True)
    RES.append((nom,R,pasa,E)); return pasa
