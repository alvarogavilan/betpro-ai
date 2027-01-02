import pandas as pd,numpy as np
G=pd.read_pickle('/home/user/ag_datos/verano/mlb_ap.pkl.todos'); G=G[(G.tipo=='R')&G.temp.between(2021,2025)&G.runs.notna()].copy(); R=pd.read_pickle('../sbr_mlb/tot.pkl')
n=lambda s:s.str.replace('Indians','Guardians').str.replace('Oakland ','').str.strip()
g=R.drop_duplicates('g')[['g','dia','ini','h','a','ph','pa']].copy(); g['k']=n(g.h)+'|'+n(g.a); g['t']=pd.to_datetime(g.ini,utc=True); G['k']=n(G.loc_n)+'|'+n(G.vis_n); G['t2']=pd.to_datetime(G.hora,utc=True)
m=G[['pk','temp','k','t2','rl','rv']].merge(g,on='k'); m['dt']=(m.t2-m.t).abs(); m=m[(m.dt<=pd.Timedelta('10h'))&(m.ph==m.rl)&(m.pa==m.rv)].sort_values('dt').drop_duplicates('pk').drop_duplicates('g')
print('partidos',G.groupby('temp').size().to_dict(),'casados',m.groupby('temp').size().to_dict())
O=['bet365','draftkings','caesars','fanduel','betmgm','bet_rivers_ny']; W=R[R.g.isin(m.g)&R.ap.between(5,16)&R.ao.between(1.5,3)&R.au.between(1.5,3)].copy(); W['o']=W.casa.map({c:i for i,c in enumerate(O)}); W=W[W.o.notna()].sort_values('o').merge(m[['g','pk','temp']],on='g')
p=W.drop_duplicates('pk')[['pk','temp','casa','ap','ao','au','ci','co','cu']]; print(p.groupby(['temp','casa']).size().unstack()); print('margen medio',(1/p.ao+1/p.au-1).mean().round(4)); p.to_pickle('../sbr_mlb/prin.pkl'); W[['pk','temp','casa','ap','ao','au','ci','co','cu']].to_pickle('../sbr_mlb/todas.pkl')
q=p.merge(G[['pk','ap','ci','espn_prov']].rename(columns={'ap':'eap','ci':'eci'}),on='pk'); q['d']=q.ap-q.eap; q['dc']=q.ci-q.eci
print(q.groupby('temp').agg(n=('d','count'),igual=('d',lambda s:(s==0).mean()),media=('d','mean'),lejos=('d',lambda s:(s.abs()>=1).mean()),cig=('dc',lambda s:(s==0).mean()))); mv=(q.ci-q.ap); print('movimiento',mv.groupby(q.temp).agg(['mean','std']).round(3).to_string())
C=G[G.temp.isin([2022,2023])&G.v_azimut.notna()&G.ab.fillna(False).astype(bool)&G.pk.isin(p.pk)]; print('al aire libre 2022-23',C.groupby('temp').size().to_dict())
C[['pk','hora','v_lat','v_lon']].rename(columns={'pk':'id','hora':'t','v_lat':'lat','v_lon':'lon'}).to_csv('../gfs_2223.csv',index=False)
