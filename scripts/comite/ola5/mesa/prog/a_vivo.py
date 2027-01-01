import pickle,sys,numpy as np,pandas as pd,datetime,collections
R=pickle.load(open('/home/user/ag_datos/ola5/mesa/kal.pkl','rb'))
u=lambda m,d:datetime.datetime(2026,m,d,tzinfo=datetime.timezone.utc).timestamp(); C1,C2=u(9,15),u(9,25)
ck=lambda p:p+.01+.07*p*(1-p); LAT=float(sys.argv[1]) if len(sys.argv)>1 else 10
B=collections.defaultdict(list)
# sesión
ult={};hoy=collections.defaultdict(list);par={}
for r in R:
    d=[]
    for n in (r['a'],r['b']):
        h=[x for x in hoy[n] if r['ini']-x<8*3600 and r['ini']>x]; d.append((len(h),(r['ini']-h[-1])/60 if h else 999)); hoy[n]=h+[r['ini']]
    r['nh']=(d[0][0],d[1][0]); da,db=d[0][1],d[1][1]; mn,mx=min(da,db),max(da,db)
    r['cal']=(0 if da<db else 1) if mn<=65 and mx-mn>=20 else None
    k=tuple(sorted((r['a'],r['b']))); w=par.get(k); r['prev']=(0 if w[1]==r['a'] else 1) if w and 1500<r['ini']-w[0]<12*3600 else None; par[k]=(r['ini'],r['a'] if r['y'] else r['b'])
def q_(r):
    """precio de a tras cada operación"""
    a=b=np.nan; q=np.empty(len(r['t']))
    for i,(k,p) in enumerate(zip(r['k'],r['p'])):
        if k==0:a=p
        else:b=p
        q[i]=(a+1-b)/2 if a==a and b==b and abs(a-1+b)<.25 else (p if k==0 else 1-p)
    return q
FEA=[]
def compra(r,t,l,lat=None):
    i=np.searchsorted(r['t'],t+(LAT if lat is None else lat)); T=r['t'];K=r['k']
    while i<len(T) and T[i]<=t+100:
        if K[i]==l:
            p=r['p'][i]; return p if .04<=p<=.96 else None
        i+=1
for r in R:
    T=r['t']
    if len(T)<2: continue
    q=q_(r); i0=r['ini']; m=(T-i0)/60; y=r['y']; dia=int(i0//86400); ep=0 if i0<C1 else 1 if i0<C2 else 2
    def bet(v,t,l,**k):
        p=compra(r,t,l,**k)
        if p is not None: B[v].append((ep,dia,p,(y if l==0 else 1-y),r['s'][4:8],r['ev']))
    at=lambda t:(q[j] if (j:=np.searchsorted(T,t,'right')-1)>=0 else np.nan)
    pre=at(i0) if (T<=i0).any() else np.nan
    # A1
    for M in (3,6,9,12,15):
        t=i0+M*60; j=np.searchsorted(T,t,'right')-1
        if j<0 or t-T[j]>180 : continue
        for l,x in ((0,q[j]),(1,1-q[j])):
            for lo,hi in ((.05,.15),(.15,.3),(.3,.45),(.45,.55),(.55,.7),(.7,.85),(.85,.95)):
                if lo<=x<hi: bet(f'A1 min{M} {lo}-{hi}',t,l)
        if t<r['fin'] and .05<q[j]<.95:
            FEA.append((r,ep,dia,M,t,q[j],at(t-60),at(t-300),pre))
    v=np.where(m>=2)[0]; v=v[T[v]<r['fin']]
    # A2
    for W in (30,60,120,300):
        idx=np.searchsorted(T,T[v]-W,'right')-1; ok=idx>=0; d=np.where(ok,q[v]-q[np.maximum(idx,0)],0)
        for X in (.1,.15,.2,.3):
            h=np.where(np.abs(d)>=X)[0]
            if len(h): i=v[h[0]]; l=0 if d[h[0]]>0 else 1; bet(f'A2 {X} en {W}s seguir',T[i],l); bet(f'A2 {X} en {W}s contra',T[i],1-l)
    # A3
    if pre==pre:
        for l,x in ((0,pre),(1,1-pre)):
            z=q if l==0 else 1-q
            for f in (.6,.7):
                if x>=f:
                    for c in (.5,.4,.3):
                        h=v[z[v]<=c]
                        if len(h): bet(f'A3 fav>={f} cae a {c} favorito',T[h[0]],l); bet(f'A3 fav>={f} cae a {c} rival',T[h[0]],1-l)
    for l in (0,1):
        z=q if l==0 else 1-q
        for c in (.25,.15):
            h=v[z[v]<=c]
            if len(h):
                g=v[(v>h[0])&(z[v]>=.5)]
                if len(g): bet(f'A4 de {c} a .5 remonta',T[g[0]],l); bet(f'A4 de {c} a .5 rival',T[g[0]],1-l)
        for c in (.9,.95):
            h=v[(z[v]>=c)&(m[v]>=6)]
            if len(h): bet(f'A7 >={c} ganador',T[h[0]],l); bet(f'A7 >={c} otro',T[h[0]],1-l)
    h=v[(m[v]>=16)&(q[v]>=.35)&(q[v]<=.65)]
    if len(h):
        i=h[0]
        if pre==pre and abs(pre-.5)>.04: l=0 if pre>.5 else 1; bet('A5 decisivo favorito',T[i],l); bet('A5 decisivo rival',T[i],1-l)
        d=q[i]-at(T[i]-120)
        if abs(d)>=.04: l=0 if d>0 else 1; bet('A5 decisivo sube',T[i],l); bet('A5 decisivo baja',T[i],1-l)
    h=v[(m[v]>=6)&(q[v]>=.35)&(q[v]<=.65)]
    if len(h):
        i=h[0]; na,nb=r['nh']
        for l,x,z in ((0,na,nb),(1,nb,na)):
            if 2<=x<=4 and z<x: bet('A6 partido 3-5 cansado',T[i],l); bet('A6 partido 3-5 rival',T[i],1-l)
        if r['cal'] is not None: bet('A6 caliente',T[i],r['cal']); bet('A6 caliente rival',T[i],1-r['cal'])
        if r['prev'] is not None: bet('A6 ganó el cruce previo',T[i],r['prev']); bet('A6 perdió el cruce previo',T[i],1-r['prev'])
    for S in (100,300):
        h=v[r['n'][v]>=S]; h=h[(q[h]>.05)&(q[h]<.95)]
        if len(h): i=h[0]; l=r['k'][i]; bet(f'A8 orden>={S} seguir',T[i],l); bet(f'A8 orden>={S} contra',T[i],1-l)
    w=np.where((T>=i0-10800)&(T<=i0-60))[0]
    if len(w)>1:
        d=q[w[-1]]-q[w[0]]
        for X in (.05,.1,.15):
            if abs(d)>=X: l=0 if d>0 else 1; bet(f'A9 previo {X} seguir',i0-60,l); bet(f'A9 previo {X} contra',i0-60,1-l)
# A10
def X_(f):
    r,ep,dia,M,t,q,a,b,pre=f; L=lambda p:np.log(np.clip(p,.02,.98)/(1-np.clip(p,.02,.98))); lq=L(q); g=lambda z:0. if z!=z else z
    return [lq,g(lq-L(a)) if a==a else 0,g(lq-L(b)) if b==b else 0,(L(pre)-lq) if pre==pre else 0,lq*(M-10)/5,0 if r['cal'] is None else 1-2*r['cal'],np.clip(r['nh'][0]-r['nh'][1],-3,3),0 if r['prev'] is None else 1-2*r['prev']]
X=np.array([X_(f) for f in FEA]); Y=np.array([f[0]['y'] for f in FEA]); EP=np.array([f[1] for f in FEA]); w=np.zeros(X.shape[1]); tr=EP==0
for _ in range(30):
    p=1/(1+np.exp(-X[tr]@w)); H=X[tr].T*(p*(1-p))@X[tr]+np.eye(len(w)); w+=np.linalg.solve(H,X[tr].T@(Y[tr]-p)-w)
print('coef',dict(zip(['precio','c60','c300','previo','minuto','caliente','npartido','cruce'],w.round(3))))
P=1/(1+np.exp(-X@w)); vis=set()
for f,p in zip(FEA,P):
    r,ep,dia,M,t,q,*_=f
    for l,pr,qq in ((0,p,q),(1,1-p,1-q)):
        for V in (.02,.05,.08):
            k=(V,r['ev'])
            if k in vis or pr/ck(min(qq+.01,.99))-1<=V: continue
            c=compra(r,t,l)
            if c and pr/ck(c)-1>V: vis.add(k); B[f'A10 modelo >{V}'].append((ep,dia,c,(r['y'] if l==0 else 1-r['y']),r['s'][4:8],r['ev']))
def st(x):
    if len(x)<5: return len(x),0,0,0,0
    d=pd.DataFrame(x,columns=['e','d','p','y','s','ev']); g=d.y/ck(d.p)-1; s=(g-g.mean()).groupby(d.d).sum(); return len(d),g.mean()*100,g.mean()*len(d)/max((s**2).sum()**.5,1e-9),d.p.mean(),d.y.mean()
if __name__=='__main__':
    out=[];
    for v,x in B.items():
        e=[st([z for z in x if z[0]==i]) for i in (0,1)]; out.append((v,e,all(a[0]>=60 and a[1]>0 and a[2]>=1 for a in e)))
    print('LAT',LAT,'variantes',len(out),'evaluables',sum(min(a[0] for a in e)>=60 for _,e,_ in out),'pasan',sum(o[2] for o in out))
    for v,e,ok in sorted(out,key=lambda o:-min(a[2] for a in o[1]))[:14]: print('*' if ok else ' ',v,' | '.join(f'n {a[0]} ROI {a[1]:+.1f} z {a[2]:+.2f} p {a[3]:.3f} g {a[4]:.3f}' for a in e))
    pickle.dump(dict(B),open(f'/home/user/ag_datos/ola5/mesa/bets_{int(LAT)}.pkl','wb'))
    a=[z for v,x in B.items() if v.startswith('A1') for z in x if z[0]<2]; print('todo A1',st(a))
