import sqlite3,sys,numpy as np,pandas as pd,collections
D='/home/user/ag_datos/esoccer/kun/'; A=[]
for f,t in (('esoccer.db',8),('esoccer_12min.db',12)):
    c=sqlite3.connect(D+f); m=pd.read_sql('select * from matches where goals_home is not null',c); o=pd.read_sql('select match_id,goal_line L,price_over o,price_under u,snap_ts_utc ts,id oid from odds_snapshots',c)
    x=o.merge(m.drop(columns='ingested_at'),left_on='match_id',right_on='id'); x['t']=t; A.append(x)
x=pd.concat(A).dropna(subset=['L','o','u','ts']); x['m0']=pd.to_datetime(x.match_dt_utc); x['min']=(pd.to_datetime(x.ts)-x.m0).dt.total_seconds()/60
x=x[(x['min']>=-3)&(x['min']<=np.where(x.t==8,12,17))]; x=x[(1/x.o+1/x.u).between(1.03,1.15)]
x=x.sort_values(['m0','match_id','min','oid'],ascending=[1,1,1,0]).reset_index(drop=True)   # dentro del mismo minuto la web lista de nuevo a viejo
x['R']=x.goals_home+x.goals_away; x['RH']=x.ht_goals_home+x.ht_goals_away; g=x.groupby('match_id')
x['k']=g.cumcount(); x['dL']=x.L-g.L.shift(1); x['dm']=x['min']-g['min'].shift(1); x['L0']=g.L.transform('first'); x['d0']=x.L-x.L0
for a in ('L','o','u','min'): x['s'+a]=g[a].shift(-1)
def gan(R,L,c,s):
    d=(R-L)*s; q=np.abs(L*4-np.round(L*4/2)*2)>.1   # cuartos de gol: media apuesta a cada lado
    f=lambda d:np.where(d>0,c-1,np.where(d==0,0,-1.)); return np.where(q,(f((R-L-.25)*s)+f((R-L+.25)*s))/2,f(d))
x['gm'],x['gn']=gan(x.R,x.L,x.o,1),gan(x.R,x.L,x.u,-1); x['sm'],x['sn']=gan(x.R,x.sL,x.so,1),gan(x.R,x.sL,x.su,-1)
x.loc[x.sL.isna(),['sm','sn']]=np.nan
if __name__=='__main__':
    print(len(x),'fotos',x.match_id.nunique(),'partidos',x.m0.min(),x.m0.max(),'margen',(1/x.o+1/x.u-1).mean().round(3)); print(x.L.mod(1).value_counts().to_dict(),(x.R<x.RH).sum())
    b=pd.cut(x['min'],[-4,0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,17]); tr=x.m0<=x.drop_duplicates('match_id').m0.quantile(.45)
    print(x[tr].groupby(['t',b],observed=True).agg(n=('gm','size'),mas=('gm','mean'),menos=('gn','mean'),linea=('L','mean'),res=('R','mean'),desc=('RH','mean')).round(3).to_string())
