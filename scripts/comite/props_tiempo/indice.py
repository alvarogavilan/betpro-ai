import numpy as np,pandas as pd,json
P=pd.read_pickle('verano/mlb_ap.pkl.todos'); P=P[(P.tipo=='R')&P.ab&(P.sched_ent!=7)&P.v_azimut.notna()].copy()
W1=json.load(open('trara/mlb_n.json'))
def raro(G,c):
    s=G.groupby(['venue','mes','temp'])[c].agg(['sum','count']); m=s.groupby(['venue','mes']).sum(); k=pd.MultiIndex.from_frame(G[['venue','mes']]); k2=pd.MultiIndex.from_frame(G[['venue','mes','temp']]); a=m.reindex(k).values-s.reindex(k2).values; return G[c]-np.where(a[:,1]>=15,a[:,0]/np.maximum(a[:,1],1),np.nan)
G=P[P.temp.isin((2021,2024,2025,2026))].copy(); G[['Tp','u','v']]=[(lambda v:[v[0]*1.8+32,v[1],v[2]])(W1.get(k,[np.nan]*3)) for k in G.pk.astype(str)]
a=np.radians(G.v_azimut); G['fu']=G.u*np.sin(a)+G.v*np.cos(a); G['dw'],G['dt']=raro(G,'fu'),raro(G,'Tp'); G['I']=3*G.dw+.33*G.dt
G=G[G.I.notna()&(G.temp>2021)][['pk','temp','fecha','t','venue','loc','vis','loc_n','vis_n','rl','rv','runs','f5','ap','ci','qo','qu','Tp','fu','dw','dt','I','espn_id']]
G.to_pickle('ola3_props_tiempo/idx.pkl'); G['m']=G.fecha.str[:7]
print(len(G),G.espn_id.notna().mean()); G['f']=np.where(G.temp<2026,G.temp.astype(str),np.where(G.fecha<'2026-07-01','2026a','2026b'))
print(G.groupby('f').agg(n=('I','size'),alto=('I',lambda s:(s>=29.7).sum()),bajo=('I',lambda s:(s<=-29.7).sum()),cal=('dt',lambda s:(s>=14.1).sum()),frio=('dt',lambda s:(s<=-14.1).sum())))
