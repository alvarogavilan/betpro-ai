import pandas as pd,numpy as np,pickle
for L,f in(('m','ncaab'),('w','ncaaw')):
    D=pd.read_pickle(f'/home/user/datos_bh/{f}.pkl'); D['id']=D.id.astype(str); print(f,'filas',len(D),'id dup',D.id.duplicated().sum())
    for y in range(2007 if L=='m' else 2016,2028):
        a=pd.read_parquet(f'datos/{L}/{y}.parquet')
        if y in(2007,2015,2027): print(list(a.columns)[:60])
        a['mi']=pd.to_numeric(a.minutes,errors='coerce'); a['g']=a.game_id.astype('int64').astype(str)
        gt=a.groupby(['g','team_id']).agg(mi=('mi','sum'),p=('points',lambda s:pd.to_numeric(s,errors='coerce').sum()),ts=('team_score','first'),n=('mi',lambda s:(s>0).sum()),ro=('athlete_id','size'),st=('starter','sum'))
        d=D[D.temp==y-1]; i=set(a.g); j=set(d.id[d.to.notna()]); k=set(d.id[d.sp.notna()])
        # equipo coincide
        x=d.merge(a.drop_duplicates(['g','team_id'])[['g','team_id','home_away','team_score']].query("home_away=='home'"),left_on='id',right_on='g')
        print(y,len(a),'part',len(i),'minutos≥195 %.2f'%(gt.mi.between(195,300)).mean(),'puntos ok %.2f'%(abs(gt.p-pd.to_numeric(gt.ts))<.5).mean(),'5 titulares %.2f'%(gt.st==5).mean(),'jug %.1f lista %.1f'%(gt.n.mean(),gt.ro.mean()),'| línea tot',len(j),'con caja',len(j&i),'hcp',len(k),len(k&i),'| local=id %.3f marcador= %.3f'%((x.h.astype(int)==x.team_id.astype(int)).mean(),(x.ph==pd.to_numeric(x.team_score)).mean()),'neutral',round(d.neu.mean(),2),'apert',d.too.notna().sum(),d.casa.value_counts().head(3).to_dict())
