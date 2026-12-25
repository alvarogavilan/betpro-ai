import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from base import *
D=pd.read_pickle(S+'pista.pkl'); val=D.to.between(90,220)&(D.pts>=70); us=(val&D.neu.astype(bool)&D.sede.notna()).values; D['w']=np.where(D.pts<D.to,1.,np.where(D.pts>D.to,0.,np.nan)); D['mes']=D.dia.dt.month
D['uu']=D.u
# logística: P(menos) según memoria, todos los neutrales
def logi(X,y,l=1e-3):
    b=np.zeros(X.shape[1])
    for _ in range(50):
        p=1/(1+np.exp(-X@b)); W=p*(1-p); H=X.T@(X*W[:,None])+l*np.eye(len(b)); b=b+np.linalg.solve(H,X.T@(y-p)-l*b)
    return b,np.linalg.inv(H)
for n,k in(('≤2019',D.f<3),('2020-26',D.f==3),('todo',D.f>0)):
    x=D[us&D.m.notna()&k&D.w.notna()]; X=np.c_[np.ones(len(x)),x.m]; b,V=logi(X,x.w.values); co=x[x.m<=-3.19]; p=1/(1+np.exp(-np.c_[np.ones(len(co)),co.m]@b)); v=np.array([1,co.m.mean()]); se=np.sqrt(v@V@v)*.25
    print(f'logística {n}: coef memoria {b[1]:+.4f} (z {b[1]/V[1,1]**.5:+.2f}) → acierto esperado en la cola {100*p.mean():.1f}% ± {100*se:.1f}; real {100*co.w.mean():.1f}% ; ROI esperado a la cuota media {100*(p.mean()*co.q.mean()-1):+.1f}%')
# forma: tramos de la memoria en 2020-26 y antes
for n,k in(('≤2019',D.f<3),('2020-26',D.f==3)):
    x=D[us&D.m.notna()&k]; b=pd.cut(x.m,[-99,-5,-4,-3.19,-2.5,-1.5,-.5,.5,1.5,3,99]); print(n,' '.join(f'{i.left:g}:{100*g.w.mean():.1f}%({len(g)})' for i,g in x.groupby(b,observed=True)))
# control por equipos: residuo previo (2 años) de cada equipo en partidos NO neutrales
L=pd.concat([D.assign(e=D.h),D.assign(e=D.a)]).sort_values(['dia','utc','id']).reset_index(drop=True); nn=(L.to.between(90,220)&(L.pts>=70)&~L.neu.astype(bool)).values
# memoria del equipo evaluada también en los neutrales: se suma sólo lo no neutral
z=np.where(nn,L.z,0.); dn=(L.dia-pd.Timestamp('2000-01-01')).dt.days.values; out=np.zeros(len(L))
for _,ix in L.groupby('e').indices.items():
    d=dn[ix]; s=n=0.; last=d[0]; i=0
    while i<len(ix):
        j=i
        while j<len(ix) and d[j]==d[i]: j+=1
        w=.5**((d[i]-last)/365.); s*=w; n*=w; last=d[i]; out[ix[i:j]]=s/(n+10)
        s+=z[ix[i:j]].sum(); n+=nn[ix[i:j]].sum(); i=j
L['me']=out; D['me']=D.id.map(L.groupby('id').me.sum())
x=D[us&D.m.notna()].copy(); x['m35']=x.mes.isin([3,4]).astype(float); x['ncaa']=(x.tipo.astype(str)=='3').astype(float); x['cf']=x.conf.astype(float); x['asp']=x.sp.abs().fillna(8)
def ols(x,c):
    X=np.c_[np.ones(len(x)),x[c].astype(float)]; y=x.z.values; I=np.linalg.inv(X.T@X); b=I@X.T@y; e=y-X@b; cl=pd.Series(x.sede.astype(str)+x.temp.astype(str)).values; M=pd.DataFrame(X*e[:,None]).groupby(cl).sum().values; V=I@(M.T@M)@I; return {k:f'{b[i+1]:+.3f} (z {b[i+1]/V[i+1,i+1]**.5:+.2f})' for i,k in enumerate(c)}
for n,k in(('≤2019',x.f<3),('2020-26',x.f==3)): print('controles',n,ols(x[k],['m']),'\n    con',ols(x[k],['m','me','to','asp','m35','ncaa','cf']))
P=x[x.m<=-3.19]; c=P.f==3
for n,k in(('conferencia (torneo de liga)',P.cf==1),('no conferencia',P.cf==0),('nov-dic',P.mes.isin([11,12])),('marzo-abril',P.m35==1),('equipos con memoria baja',P.me<P.me.median()),('equipos con memoria alta',P.me>=P.me.median()),('total ≥140',P.to>=140),('total <140',P.to<140)): print(f'{n:28s}',r(P.u[k]),'| 2020-26',r(P.u[k&c]))
# una apuesta por sede y día / clústeres sede-temporada
g=P.groupby(['sede','temp']).agg(n=('u','size'),s=('u','sum')); print('sede-temporada',len(g),'en verde',(g.s>0).mean().round(3)); 
for n,k in(('todo',P.f>0),('2020-26',c)):
    e=(P.u[k]-P.u[k].mean()).groupby([P.sede[k],P.temp[k]]).sum(); print('  z por sede-temporada',n,round(P.u[k].sum()/np.sqrt((e**2).sum()),2))
# quién ya sabía: mismas pistas elegidas con datos hasta el año anterior y mínimo de partidos
P2=P.assign(np_=[ ((D.sede==s)&us&(D.dia<d)).sum() for s,d in zip(P.sede,P.dia)])
for a,b in((0,10),(10,25),(25,60),(60,9999)): k=(P2.np_>=a)&(P2.np_<b); print(f'partidos previos {a}-{b}',r(P2.u[k]),'| 2020-26',r(P2.u[k&c]))
# azar 1000x: sedes barajadas dentro de temporada×mes×conferencia, y por bloques (sede-temporada)
rng=np.random.default_rng(3); N=D[us].reset_index(drop=True); dn=((N.dia-pd.Timestamp('2000-01-01')).dt.days.values).astype(float); zz=N.z.values; u=N.u.values; f=N.f.values
def memo(sd):
    o=np.argsort(sd,kind='stable'); s=sd[o]; d=dn[o]; v=zz[o]; out=np.full(len(sd),np.nan); S_=n=0.; i=0; L_=len(o); ant=-1; last=0
    while i<L_:
        if s[i]!=ant: S_=n=0.; ant=s[i]; last=d[i]
        j=i
        while j<L_ and s[j]==s[i] and d[j]==d[i]: j+=1
        w=.5**((d[i]-last)/730); S_*=w; n*=w; last=d[i]
        if n>0: out[o[i:j]]=S_/(n+10)
        S_+=v[i:j].sum(); n+=j-i; i=j
    return out
sd=pd.factorize(N.sede.astype(str))[0]; m0=memo(sd); print('comprobación',(m0<=-3.19).sum(),r(u[m0<=-3.19]))
A=[g.values for _,g in pd.Series(np.arange(len(N))).groupby([N.temp,N.dia.dt.month,N.conf.astype(int)])]
bl=pd.factorize(N.sede.astype(str)+'|'+N.temp.astype(str)+'|'+(N.dia.dt.month<7).astype(str))[0]; B=pd.DataFrame(dict(bl=bl,sd=sd,k=N.temp.astype(str)+(N.dia.dt.month<7).astype(str))).drop_duplicates('bl').set_index('bl').sort_index()
R=[];Q=[]
for it in range(1000):
    s=sd.copy()
    for ix in A: s[ix]=s[rng.permutation(ix)]
    m=memo(s); k=m<=-3.19; R.append((u[k].mean(),u[k&(f==3)].mean()))
    q=B.sd.values.copy()
    for _,ix in B.reset_index().groupby('k').indices.items(): q[ix]=q[rng.permutation(ix)]
    m=memo(q[bl]); k=m<=-3.19; Q.append((u[k].mean(),u[k&(f==3)].mean()))
for n,T in(('sedes barajadas partido a partido (temporada×mes×liga)',R),('por bloques sede-temporada (solo rompe la persistencia entre años)',Q)):
    T=np.array(T); k=m0<=-3.19; a,b=u[k].mean(),u[k&(f==3)].mean(); print(f'azar {n}: media {100*T[:,0].mean():+.1f}% p {(T[:,0]>=a).mean():.3f} | 2020-26 media {100*T[:,1].mean():+.1f}% p {(T[:,1]>=b).mean():.3f}')
