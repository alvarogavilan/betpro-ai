import sys; sys.path.insert(0,'/home/user/ag_datos/ola4/estudios/progs')
from comun import *
B=pd.read_pickle(D+'mapa/base.pkl')
EV=[('nfl','2011-09-08',-1,0),('college-football','2012-08-30',-1,0),('ncaab','2013-11-08',1,0),('ncaab','2015-11-13',1,0),('nba','2018-10-16',1,1),('nfl','2018-09-06',1,1),('ncaab','2019-11-05',-1,1),('mlb','2021-04-01',-1,1),('nba','2021-10-19',-1,1),('mlb','2023-03-30',1,2),('college-football','2023-08-26',-1,2),('ncaab','2023-11-06',1,2),('nfl','2024-09-05',1,2),('nfl','2025-09-04',1,2)]
R=[]
for l,a,s,ep in EV:
    i=pd.Timestamp(a,tz='UTC')+pd.Timedelta(hours=10); x=B[(B.liga==l)&(B.t>=i)&(B.t<i+pd.Timedelta(days=30))&(B.tipo!=1)&B.to.between(3,300)&B.ph.notna()]; m=x.ph+x.pa-x.to; q=lambda c:x[c].where(x[c].between(1.5,2.6)).fillna(1.909)
    R.append(pd.DataFrame(dict(ev=l+a[:4],ep=ep,d=(x.t-pd.Timedelta(hours=8)).dt.date.astype(str)+l,r=liq(s*m,q('qo') if s>0 else q('qu')),c=liq(-s*m,q('qu') if s>0 else q('qo')),real=x.qo.notna())))
N=pd.read_pickle(D+'ncaab_lineas.pkl'); K=pd.read_pickle(D+'cfb/base.pkl')
for F,l,a,s in((N.rename(columns={'to':'T'}),'ncaab','2013-11-08',1),(N.rename(columns={'to':'T'}),'ncaab','2015-11-13',1),(K.rename(columns={'tot':'T'}),'college-football','2012-08-30',-1)):
    t=pd.to_datetime(F.t,utc=True); i=pd.Timestamp(a,tz='UTC')+pd.Timedelta(hours=10); x=F[(t>=i)&(t<i+pd.Timedelta(days=30))&F['T'].between(20,300)&F.ph.notna()]; t=t[x.index]; m=x.ph+x.pa-x['T']; y=a[:4]
    R=[r for r in R if not(len(r) and r.ev.iloc[0]==l+y)]; R.append(pd.DataFrame(dict(ev=l+y,ep=0,d=(t-pd.Timedelta(hours=8)).dt.date.astype(str)+l,r=liq(s*m,1.909),c=liq(-s*m,1.909),real=False)))
X=pd.concat(R); print(X.groupby('ev').agg(n=('r','size'),cuota_real=('real','mean')))
print(prueba('10a lado del cambio',X,0),prueba('10b lado contrario',X.assign(r=X.c),0)); v=X[X.ep<2]
for e,g in v.groupby('ev'): print(' ',e,est(g.r,g.d))
