"""A3 (informativo): modelo campo propio L1000, entrenado con años anteriores; 2022-23 con Bet365. Y sensibilidad de VUELO: normales como las del motor (sin 2022-23) y otras casas."""
import json,io,contextlib,sys,numpy as np,pandas as pd
D='/home/user/ag_datos/'; G0=pd.read_pickle(D+'verano/mlb_ap.pkl.todos').reset_index(drop=True); p=pd.read_pickle('../sbr_mlb/prin.pkl').set_index('pk'); k=G0.temp.isin([2022,2023])
for a,b in(('ap','ap'),('ci','ci'),('qo','ao'),('qu','au')): G0.loc[k,a]=G0.pk[k].map(p[b])
NV=json.load(open('../gfs_2223.json'))
src=open('/home/user/betpro-ai/scripts/comite/temperatura_rara/ronda3.py').read().split("for n,k,mas in(")[0].replace('P=pd.read_pickle(sys.argv[1])','P=G0').replace('(2021,2024,2025,2026)','(2021,2022,2023,2024,2025,2026)').replace("W1=json.load(open(t+'/mlb_n.json'))","W1={**json.load(open(t+'/mlb_n.json')),**NV}")
sys.argv=['x','',D+'gefs',D+'trara']
with contextlib.redirect_stdout(io.StringIO()): exec(src)
m=open('/home/user/betpro-ai/scripts/comite/mlb_campo_propio/modelo.py').read(); m=m[m.index("A=A.reset_index(drop=True)"):m.index("E_=A.temp.between")]; exec(m)
q,hi,lo=ajusta(1000); N=A.temp.isin([2022,2023]).values; b=q<=lo; a=q>=hi
print('A3 Menos 2022-23',r(A[b&N],0),{y:r(A[b&(A.temp==y).values],0) for y in(2022,2023)},'| Más (informativo)',r(A[a&N],1)); z=A[b&N]; u=ga(z,z.ap-.5,0); print('media peor',round(100*np.nanmean(u),1)); print('A2 con todo 2014-26',r(A[((A.dw<=-3)&(A['dt']<=-3)&(A.I<=-29.7)).values],0),'media peor',round(100*np.nanmean(ga(*(lambda z:(z,z.ap-.5,0))(A[((A.dw<=-3)&(A['dt']<=-3)&(A.I<=-29.7)).values]))),1))
# VUELO con normales del motor: campo y mes de 2021, 2024-26
B=A[A.temp>=2021]; n=B[~B.temp.isin([2022,2023])].assign(f0=lambda d:d.fu,t0=lambda d:d.Tp).groupby(['venue','mes'])[['f0','t0']].mean(); B=B.join(n,on=['venue','mes']); B['I2']=3*(B.fu-B.f0)+.33*(B.Tp-B.t0); s=B[(B.I2>=29.7)&B.temp.isin([2022,2023])]; print('VUELO 2022-23 con normales del motor',r(s,1),'| solo los que no marca el calor',r(s[s['dt']<14.1],1))
T=pd.read_pickle('../sbr_mlb/todas.pkl'); V=B[(B.I>=29.7)][['pk','temp','runs','dd']]; 
for c,g in T.merge(V[['pk','runs','dd']],on='pk').groupby('casa'):
    w=g.runs-g.ap; u=pd.Series(np.where(w>0,g.ao-1,np.where(w<0,-1.,0)),g.index); print('  VUELO',c,len(u),{int(y):round(100*x.mean(),1) for y,x in u.groupby(g.temp)},'total',round(100*u.mean(),1))
w=T.merge(V[['pk','runs','dd']],on='pk').sort_values(['pk','ap','ao'],ascending=[True,True,False]).drop_duplicates('pk'); d=w.runs-w.ap; u=np.where(d>0,w.ao-1,np.where(d<0,-1.,0)); print('  VUELO mejor línea de las seis casas',len(u),round(100*u.mean(),1),{int(y):round(100*u[(w.temp==y).values].mean(),1) for y in w.temp.unique()})
v=A[(A.I>=29.7)]; print('VUELO todas las temporadas (2011-26, con 2022-23 de Bet365)',r(v,1),'| 2021-26',r(v[v.temp>=2021],1),'| carreras − apertura 2011-19',round((v.runs-v.ap)[v.temp<2020].mean(),2),'2021-26',round((v.runs-v.ap)[v.temp>2020].mean(),2),'| todos 2021-26',round((A.runs-A.ap)[A.temp>2020].mean(),2),'todos 2011-19',round((A.runs-A.ap)[A.temp<2020].mean(),2))
