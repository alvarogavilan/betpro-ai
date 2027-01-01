import sys;sys.path.insert(0,'/home/user/ag_datos/ola4/futbol')
from comun import *
from collections import defaultdict,deque
n=pd.read_pickle(O+'n.pkl');bad=(n.l.abs()>3.5)|((n.l*4).round(4)%1!=0);n.loc[bad,['l','S','bhH','bhA','vhH','vhA']]=np.nan
n=n.sort_values(['f','div'],kind='stable').reset_index(drop=True)
for c in('O','U','hH','hA'):
    n['q'+c]=n['b'+c].where(n.f>='2019-07-01',n['v'+c]);n['q'+c]=n['q'+c].where(n['q'+c].between(1.1,7))
n['rO'],n['rU']=np.where(n.g>2.5,n.qO-1,-1.),np.where(n.g<2.5,n.qU-1,-1.);n.loc[n.qO.isna(),'rO']=np.nan;n.loc[n.qU.isna(),'rU']=np.nan
n['rH'],n['rA']=ah(n.m,n.l,n.qhH),ah(-n.m,-n.l,n.qhA)
e=pd.read_pickle('/home/user/ag_datos/mapa/base.pkl');e=e[e.dep=='soccer'].copy();e['f']=pd.to_datetime(e.d);e=e[e.f>='2021-01-01'].drop_duplicates('id')
e['m']=e.ph-e.pa;e['g']=e.ph+e.pa;e['div']=e.liga
for a,b in(('qo','qu'),('qh','qa')):
    s=1/e[a]+1/e[b];k=s.between(1,1.15)&e[a].between(1.1,7)&e[b].between(1.1,7);e.loc[~k,[a,b]]=np.nan
e['rO']=ah(e.g,-e.to,e.qo);e['rU']=ah(-e.g,e.to,e.qu);e['rH']=ah(e.m,e.sp,e.qh);e['rA']=ah(-e.m,-e.sp,e.qa)
po,_=potencia(e.qo,e.qu);ph,_=potencia(e.qh,e.qa);e['lam']=e.to+(po-.5)*3.5;e['S']=sup(e.sp,ph);e.loc[(e.to>6)|(e.sp.abs()>4),['lam','S']]=np.nan
e=e.sort_values(['f','t'],kind='stable').reset_index(drop=True);e['hn2']=e.h.astype(str);e['h'],e['a']=e.hn2,e.a.astype(str)
print('ESPN',len(e),'control ROI O/U/H/A',[round(100*e[c].mean(),1) for c in('rO','rU','rH','rA')],'FD',[round(100*n[c].mean(),1) for c in('rO','rU','rH','rA')],np.polyfit(e.S[e.S.notna()],e.m[e.S.notna()],1),np.polyfit(e.lam[e.lam.notna()],e.g[e.lam.notna()],1))
def rasgos(d,tot,clave):
    """memorias solo con días anteriores"""
    N=len(d);casa=np.full(N,np.nan);ps=np.full(N,np.nan);pl=np.full(N,np.nan)
    D=defaultdict(lambda:deque(maxlen=20));R={};K=defaultdict(int);mu=defaultdict(lambda:(2.6,.3))
    L=list(zip(d.f.values,d['div'],d.h,d.a,d.S.values,d[tot].values,d.lam.values));i=0
    while i<N:
        j=i
        while j<N and L[j][0]==L[i][0]:j+=1
        for x in range(i,j):
            _,v,h,a,S,t,l=L[x];q=D[(h,v if clave else 0)]
            if len(q)>=8:casa[x]=np.mean(q)
            if K[h]>=8 and K[a]>=8:
                ps[x]=R[h][0]-R[a][0]+mu[v][1];pl[x]=mu[v][0]+R[h][1]+R[a][1]
        for x in range(i,j):
            _,v,h,a,S,t,l=L[x]
            if t==t:D[(h,v if clave else 0)].append(t)
            if S==S and l==l:
                rh,ra=R.get(h,(0.,0.)),R.get(a,(0.,0.));m0,m1=mu[v];es=S-(rh[0]-ra[0]+m1);el=l-(m0+rh[1]+ra[1])
                b=.15 if K[h]>=8 else .3;c=.15 if K[a]>=8 else .3
                R[h]=(rh[0]+b*es,rh[1]+b*el/2);R[a]=(ra[0]-c*es,ra[1]+c*el/2);mu[v]=(m0+.01*el,m1+.01*es);K[h]+=1;K[a]+=1
        i=j
    return casa,ps,pl
n['casa'],n['ps'],n['pl']=rasgos(n,'lam',False);e['casa'],e['ps'],e['pl']=rasgos(e,'to',False)
ex=lambda d,k,c:dict(h=d.h[k],div=d['div'][k],q=d[c][k],j=np.flatnonzero(k))
def P(nom,fas,d,k,c):
    k=np.asarray(k.fillna(False) if hasattr(k,'fillna') else k,bool);qq={'rO':'qO' if 'qO' in d else 'qo','rU':'qU' if 'qU' in d else 'qu','rH':'qhH' if 'qhH' in d else 'qh','rA':'qhA' if 'qhA' in d else 'qa'}[c];prueba(nom,fas,d.f[k],d[c][k],ex(d,k,qq))
print('== C1');D=n.lam-n.casa
for u in(.35,.5):P(f'C1 campo λ >= +{u} -> Menos','F2',n,D>=u,'rU')
for u in(.35,.5):P(f'C1 campo λ <= -{u} -> Más','F2',n,D<=-u,'rO')
print('== C2')
n['pct']=np.nan
for v,x in n.groupby('div'):
    f=x.f.values;l=x.lam.values;o=np.full(len(x),np.nan)
    a=np.searchsorted(f,f-np.timedelta64(400,'D'));b=np.searchsorted(f,f)
    for i in range(len(x)):
        w=l[a[i]:b[i]];w=w[w==w]
        if len(w)>=150 and l[i]==l[i]:o[i]=(w<l[i]).mean()+.5*(w==l[i]).mean()
    n.loc[x.index,'pct']=o
for u in(.01,.03):P(f'C2 liga {u:.0%} más alto -> Menos','F2',n,n.pct>=1-u,'rU')
for u in(.01,.03):P(f'C2 liga {u:.0%} más bajo -> Más','F2',n,n.pct<=u,'rO')
print('== C3');DS=n.S-n.ps;DL=n.lam-n.pl
print('   dif: sd S',DS.std().round(3),'sd λ',DL.std().round(3))
for u in(.35,.5):P(f'C3 supremacía >= +{u} -> contra local','F2',n,DS>=u,'rA');P(f'C3 supremacía <= -{u} -> contra visitante','F2',n,DS<=-u,'rH')
for u in(.3,.45):P(f'C3 λ equipos >= +{u} -> Menos','F2',n,DL>=u,'rU');P(f'C3 λ equipos <= -{u} -> Más','F2',n,DL<=-u,'rO')
print('== C4');D=e.to-e.casa;DS=e.S-e.ps;DL=e.lam-e.pl
P('C4 ESPN campo >= +0,5 -> Menos','F5',e,D>=.5,'rU');P('C4 ESPN campo <= -0,5 -> Más','F5',e,D<=-.5,'rO')
P('C4 ESPN equipos λ >= +0,4 -> Menos','F5',e,DL>=.4,'rU');P('C4 ESPN equipos λ <= -0,4 -> Más','F5',e,DL<=-.4,'rO')
P('C4 ESPN supremacía >= +0,5 -> contra local','F5',e,DS>=.5,'rA');P('C4 ESPN supremacía <= -0,5 -> contra visitante','F5',e,DS<=-.5,'rH')
print('== B3 ESPN')
k=(e.sp.abs()>=1.5)&(e.lam<=2.7);e['rdeb'],e['qdeb']=np.where(e.sp<0,e.rA,e.rH),np.where(e.sp<0,e.qa,e.qh);prueba('B3 ESPN favorito grande y total corto -> débil hcp','F5',e.f[k],e.rdeb[k],dict(h=e.h[k],div=e['div'][k],q=e.qdeb[k]))
s=1/e.mh+1/e.mx+1/e.ma;k=(e.sp.abs()<=.25)&(e.lam>=3.2)&s.between(1,1.15);prueba('B3 ESPN igualado y total alto -> empate','F5',e.f[k],np.where(e.m==0,e.mx-1,-1.)[k],dict(h=e.h[k],div=e['div'][k],q=e.mx[k]))
print('== D1')
# temporada por corte de >=45 días sin liga
def temporada(d):
    d['tp']=0;d['res']=(d.g-d.lam).clip(-4,4);d['ml']=np.nan;d['nl']=0;d['jor']=0
    for v,x in d.groupby('div'):
        f=x.f.values;t=np.r_[0,np.cumsum(np.diff(f)>=np.timedelta64(45,'D'))];d.loc[x.index,'tp']=t
        r=x.res.values;b=np.searchsorted(f,f);ini=np.searchsorted(t,t);o=np.full(len(x),np.nan);c=np.zeros(len(x),int);eq=len(set(x.h));cuenta=defaultdict(int);J=np.zeros(len(x),int)
        for i in range(len(x)):
            w=r[max(ini[i],b[i]-60):b[i]];w=w[w==w];c[i]=len(w);o[i]=w.mean() if len(w) else np.nan
        hh,aa=x.h.values,x.a.values
        for i in range(len(x)):cuenta[(t[i],hh[i])]+=1;cuenta[(t[i],aa[i])]+=1;J[i]=min(cuenta[(t[i],hh[i])],cuenta[(t[i],aa[i])])
        d.loc[x.index,'ml']=o;d.loc[x.index,'nl']=c;d.loc[x.index,'jor']=J
temporada(n);temporada(e)
for d,t,fs,mi in((n,'FD','F2',60),(e,'ESPN','F5',40)):
    for s,c,w in((1,'rO','Más'),(-1,'rU','Menos')):
        P(f'D1 {t} liga va {s*.25:+} goles -> {w}',fs,d,(d.nl>=mi)&(s*d.ml>=.25),c);P(f'D1 {t} lo mismo hasta jornada 12',fs,d,(d.nl>=30)&(d.jor<=12)&(s*d.ml>=.25),c)
print('== D2')
sup_={'E1':'E0','E2':'E1','E3':'E2','EC':'E3','SC1':'SC0','SC2':'SC1','SC3':'SC2','D2':'D1','I2':'I1','SP2':'SP1','F2':'F1'}
eqs=n.groupby(['div','temp']).apply(lambda x:set(x.h)|set(x.a));ts=sorted(n.temp.unique());pr={b:a for a,b in zip(ts,ts[1:])}
jt=n.groupby(['div','temp']).ngroup();cu=defaultdict(int);jh=np.zeros(len(n),int);ja=np.zeros(len(n),int)
for i,(g,h,a) in enumerate(zip(jt,n.h,n.a)):cu[(g,h)]+=1;cu[(g,a)]+=1;jh[i]=cu[(g,h)];ja[i]=cu[(g,a)]
n['jh'],n['ja']=jh,ja
de=lambda c:np.array([(v in sup_ and t in pr and (sup_[v],pr[t]) in eqs.index and x in eqs[(sup_[v],pr[t])]) for v,t,x in zip(n['div'],n.temp,n[c])])
Dh,Da=de('h'),de('a');k1=Dh&~Da&(n.jh<=6);k2=Da&~Dh&(n.ja<=6)
def dos(nom,fas,L,d=n):
    b=pd.concat([pd.DataFrame({'f':d.f[k],'r':d[c][k],'h':d[t][k],'div':d['div'][k],'q':d[{'rH':'qhH','rA':'qhA'}[c]][k]}) for k,c,t in L]);prueba(nom,fas,b.f,b.r,{c:b[c] for c in('h','div','q')})
dos('D2 recién descendido, 6 primeras -> en contra hcp','F2',[(k1,'rA','h'),(k2,'rH','a')])
print('== D3')
def dias(d):
    u={};o=np.full((len(d),2),np.nan)
    for i,(f,v,h,a) in enumerate(zip(d.f,d['div'],d.h,d.a)):
        for z,x in enumerate((h,a)):
            if (v,x) in u:o[i,z]=(f-u[(v,x)]).days
            u[(v,x)]=f
    return o
X=pd.read_pickle('/home/user/ag_datos/futbol-tiempo/partidos.pkl');X=X[X.tipo=='nueva'].copy();X['f']=pd.to_datetime(X.Date,dayfirst=True);X['div'],X['h'],X['a'],X['m']=X['div'],X.local,X.visit,X.gl-X.gv;X=X.sort_values('f',kind='stable').reset_index(drop=True)
for s in 'HDA':
    X['q'+s]=X['B365C'+s].fillna(X['PSC'+s]).fillna(X['AvgC'+s]);n['x'+s]=n['bc'+s].fillna(n['pc'+s]).fillna(n['b'+s])
# parón invernal a mitad de temporada: 40-120 días, ligas de otoño-primavera (regreso ene-abr); otras con parón de verano/Apertura no cuentan
INV={'AUT','DNK','POL','ROU','RUS','SWZ'}|set(n['div'].unique())
def par(d,INV,ligames=None):
    o=dias(d);k=(o.min(1)>=40)&(o.max(1)<=130)&d.f.dt.month.isin([1,2,3,4]).values;return k&(d['div'].isin(INV).values)
kn=par(n,INV);kx=par(X,INV);ESP={'aut.1','den.1','sui.1','rus.1','bel.1','sco.1','sco.2','ger.1','ger.2','fra.1','fra.2','ned.1','ned.2','por.1','tur.1','gre.1','ita.1','ita.2','esp.1','esp.2','eng.1','eng.2','eng.3','eng.4','eng.5'}
ke=par(e,ESP)
mal=n.temp.isin(['2021','1920']);kn=kn&~((n.f>='2020-04-01')&(n.f<='2020-08-31')).values;kx=kx&~((X.f>='2020-04-01')&(X.f<='2020-08-31')).values
print('   casos FD',kn.sum(),'FDX',kx.sum(),'ESPN',ke.sum(),pd.Series(X['div'][kx]).value_counts().to_dict(),pd.Series(e['div'][ke]).value_counts().to_dict())
FDL={'aut.1','den.1','sui.1','rus.1'}
b=pd.concat([pd.DataFrame({'f':n.f[kn],'r':n.rU[kn],'h':n.h[kn],'div':n['div'][kn],'q':n.qU[kn]})[lambda x:x.f>='2021-01-01'],pd.DataFrame({'f':e.f[ke],'r':e.rU[ke],'h':e.h[ke],'div':e['div'][ke],'q':e.qu[ke]})[lambda x:x['div'].isin(FDL)]])
prueba('D3 vuelta de invierno -> Menos','F5',b.f,b.r,{c:b[c] for c in('h','div','q')})
for s,w in(('D','empate'),('H','local')):
    b=pd.concat([pd.DataFrame({'f':d.f[k],'r':np.where((d.m==0) if s=='D' else (d.m>0),d[c+s]-1,-1.)[k],'h':d.h[k],'div':d['div'][k],'q':d[c+s][k]}) for d,k,c in((n,kn,'x'),(X,kx,'q'))]);b=b[b.q.between(1.1,7)];prueba(f'D3 vuelta de invierno -> {w}','F4',b.f,b.r,{c:b[c] for c in('h','div','q')})
print('== D4');ult={};pa=np.zeros((len(n),2))
for i,(h,a,m,hr,ar,t) in enumerate(zip(n.h,n.a,n.m,n.hr,n.ar,n.temp)):
    for z,x in enumerate((h,a)):
        u=ult.get(x)
        if u and u[1]==t:pa[i,z]=u[0]
    ult[h]=(-1 if m<=-3 and hr>0 and ar==0 else 1 if m>=3 and ar>0 and hr==0 else 0,t);ult[a]=(-1 if m>=3 and ar>0 and hr==0 else 1 if m<=-3 and hr>0 and ar==0 else 0,t)
dos('D4 perdió por >=3 con roja propia -> a favor','F2',[((pa[:,0]==-1)&(pa[:,1]==0),'rH','h'),((pa[:,1]==-1)&(pa[:,0]==0),'rA','a')])
dos('D4 ganó por >=3 con roja del rival -> en contra','F2',[((pa[:,0]==1)&(pa[:,1]==0),'rA','h'),((pa[:,1]==1)&(pa[:,0]==0),'rH','a')])
print('== D5');c=n.groupby(['div','f']).h.transform('size');ne=n.groupby(['div','temp']).h.transform('nunique');k=(c==1)&(ne>=16)&(np.minimum(n.jh,n.ja)>=1)
P('D5 partido único del día -> Menos','F2',n,k,'rU');dos('D5 partido único -> no favorito hcp','F2',[(k&(n.l<0),'rA','a'),(k&(n.l>0),'rH','h')])
n.to_pickle(O+'n2.pkl');e[['div','f','t','h','a','hn','an','m','g','to','qo','qu','sp','qh','qa','rO','rU','rH','rA','lam','S','casa','ps','pl','ml','nl','jor','cto','toap']].to_pickle(O+'e2.pkl')
cierra('cd')
