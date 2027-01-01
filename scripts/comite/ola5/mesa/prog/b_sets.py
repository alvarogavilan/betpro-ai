import pandas as pd,numpy as np,math,collections,functools
D=pd.read_pickle('/home/user/ag_datos/ola5/mesa/dsa.pkl'); L5=['Setka Cup','TT Elite Series','TT Cup','Liga Pro','Czech Liga Pro']
D=D[D.lig.isin(L5)&D.est.str.contains("'Ended'")].copy()
def val(s):
    w=[0,0]
    for x,y in s:
        if 3 in w: return False
        M,m=max(x,y),min(x,y)
        if not((M==11 and m<=9) or (M>11 and M-m==2)): return False
        w[x<y]+=1
    return 3 in w and len(s)==sum(w)
print('crudos',len(D)); D=D[D.s.map(val)]; D=D.sort_values(['ini','id']).reset_index(drop=True); print('válidos',len(D))
D['t']=pd.to_datetime(D.ini).astype('int64')//10**9 if str(pd.to_datetime(D.ini).dtype).find('ns')>0 else pd.to_datetime(D.ini).map(lambda x:x.timestamp()); D['d']=D.ini.str[:10]; D['ep']=np.where(D.d<'2026-11-25',0,np.where(D.d<'2026-12-01',1,2))
D['na']=D.s.map(len); D['pa']=D.s.map(lambda s:sum(x for x,_ in s)); D['pb']=D.s.map(lambda s:sum(y for _,y in s)); D['y']=(D.s.map(lambda s:sum(x>y for x,y in s))==3).astype(int)
# fuerza previa por puntos (ridge secuencial diario): theta en logit de ganar el punto
LO=lambda p:math.log(p/(1-p))
rat={};th=np.zeros(len(D));nn=np.zeros(len(D)); hoy=collections.defaultdict(list); na_=np.zeros((len(D),2)); cr=np.zeros(len(D)); vist={}
for i,r in enumerate(D.itertuples()):
    ka,kb=(r.lig,r.ida),(r.lig,r.idb); a=rat.get(ka,[0.,0]);b=rat.get(kb,[0.,0]); th[i]=a[0]-b[0]; nn[i]=min(a[1],b[1])
    for j,k in enumerate((ka,kb)): h=[x for x in hoy[k] if r.t-x<9*3600]; na_[i,j]=len(h); hoy[k]=h+[r.t]
    kk=(r.lig,)+tuple(sorted((r.ida,r.idb))); cr[i]=r.t-vist.get(kk,-1e12)<12*3600; vist[kk]=r.t
    e=1/(1+math.exp(-(a[0]-b[0]))); o=(r.pa+2)/(r.pa+r.pb+4)-.5-(e-.5)*(r.pa+r.pb)/(r.pa+r.pb+4)
    for k,z,s in ((ka,a,1),(kb,b,-1)): K=4*.8/(z[1]+4); rat[k]=[z[0]+s*K*o*.5*1.0,z[1]+1]
D['th'],D['nn'],D['ha'],D['hb'],D['cr']=th,nn,na_[:,0],na_[:,1],cr
# escala de theta y dispersión residual con ENTRENO, máxima verosimilitud de puntos y de ganador
@functools.lru_cache(None)
def setp(pi):
    """p en milésimas -> P(ganar set), dist de total de puntos del set dado ganar/perder"""
    p=pi/1000; w=np.zeros(60);l=np.zeros(60)
    for m in range(10): w[11+m]=math.comb(10+m,m)*p**11*(1-p)**m; l[11+m]=math.comb(10+m,m)*(1-p)**11*p**m
    d=math.comb(20,10)*p**10*(1-p)**10; k=22
    while k<60: w[k]+=d*p*p;l[k]+=d*(1-p)**2;d*=2*p*(1-p);k+=2
    return w,l
@functools.lru_cache(None)
def match(pi):
    w,l=setp(pi); st={(0,0):np.array([1.])}; out=[np.zeros(200),np.zeros(200)]; ns=np.zeros(6)
    for _ in range(5):
        n={}
        for (a,b),v in st.items():
            for z,(x,y) in ((w,(a+1,b)),(l,(a,b+1))):
                c=np.convolve(v,z)[:200]; c=np.pad(c,(0,200-len(c)))
                if 3 in (x,y): out[0 if x==3 else 1]+=c; ns[x+y]+=c.sum()
                else: n[(x,y)]=n.get((x,y),0)+c
        st=n
    return out[0].sum(),ns,out[0]+out[1]
if __name__=='__main__':
    k=(D.ep==0)&(D.nn>=5)
    # calibrar ganador = logística(c*theta)
    from math import exp
    x=D.th[k].values;y=D.y[k].values;c=1.
    for _ in range(50): p=1/(1+np.exp(-c*x)); c+=((y-p)*x).sum()/((p*(1-p)*x*x).sum())
    print('escala',round(c,2),'n',k.sum())
    D['pw']=1/(1+np.exp(-c*D.th)); g=np.arange(300,701); W=np.array([match(int(z))[0] for z in g]); D['pi']=[int(g[np.argmin(abs(W-z))]) for z in D.pw]
    for e in (0,1,2): q=D[(D.ep==e)&(D.nn>=5)]; print('ep',e,len(q),'logloss',round(-(q.y*np.log(q.pw)+(1-q.y)*np.log(1-q.pw)).mean(),4)); print('   calib',[(round(z.pw.mean(),2),round(z.y.mean(),3),len(z)) for _,z in q.groupby(pd.cut(q.pw,[0,.2,.35,.45,.55,.65,.8,1]))])
    D.to_pickle('/home/user/ag_datos/ola5/mesa/b.pkl')
