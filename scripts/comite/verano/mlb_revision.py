"""Revisión independiente de la regla MLB con GFS. Uso: mlb_revision.py <dir verano> <dir gfs>"""
import sys,json,glob,numpy as np,pandas as pd
V,D=sys.argv[1:3]; G=pd.read_pickle(V+'/mlb_ap.pkl.todos'); T={}; [T.update(json.load(open(f))) for f in glob.glob(D+'/20*.json')]
G=G[(G.tipo=='R')&G.ab&(G.sched_ent!=7)].copy(); g=G.groupby(['venue','mes','temp']).w_temp.agg(['sum','count']).reset_index(); N={}
for (v,m),x in g.groupby(['venue','mes']):
    for y in range(2021,2027): p=x[x.temp<y]; N[v,m,y]=p['sum'].sum()/p['count'].sum() if p['count'].sum()>=15 else np.nan
G=G[G.temp>=2021].copy(); G['T']=G.pk.astype(str).map(T); G['nor']=[N.get(k,np.nan) for k in zip(G.venue,G.mes,G.temp)]; G['e']=G['T']-G.w_temp; s=G.groupby(['venue','temp']).e.agg(['sum','count']); tot=s.groupby('venue').sum()
G['ses']=[(tot.loc[v,'sum']-s.loc[(v,y),'sum'])/max(1,tot.loc[v,'count']-s.loc[(v,y),'count']) if tot.loc[v,'count']>s.loc[(v,y),'count'] else 0. for v,y in zip(G.venue,G.temp)]; G['x']=G['T']-G.ses-G.nor
print('con GFS',G['T'].notna().groupby(G.temp).mean().round(3).to_dict(),'corr GFS-oficial',round(G['T'].corr(G.w_temp),3),'error medio abs',round((G['T']-G.ses-G.w_temp).abs().mean(),2),'sesgo por campo entre',round(G.ses.min(),1),round(G.ses.max(),1))
def inf(u): u=np.asarray(u,float); return f'n {len(u):4d} {100*(u>0).sum()/max(1,(u!=0).sum()):4.1f}% {100*u.mean():+5.1f}% z {u.mean()/(u.std()/len(u)**.5):+.2f}' if len(u)>9 else f'n {len(u)}'
def dia(d,u): h=pd.DataFrame(dict(f=d.fecha.values,u=u)).groupby('f').u.agg(['sum','count']); r=h['sum'].sum()/h['count'].sum(); return round(r/(np.sqrt(((h['sum']-r*h['count'])**2).sum())/h['count'].sum()),2)
ga=lambda d,l,q:np.where(d.runs>l,q-1,np.where(d.runs<l,-1.,0))
A=G[G.ap.between(5,16)].copy(); A['q']=A.qo.fillna(1.89); A['u']=ga(A,A.ap,A.q); B=A[A.temp>=2024]
for c in (10,12,14.1,16,18):
    z=B[B.x>=c]; print(f'2024-26 APERTURA ≥{c}',inf(z.u),'z día',dia(z,z.u.values),{int(y):inf(w.u) for y,w in z.groupby('temp')} if c==14.1 else '','<<< PRINCIPAL' if c==14.1 else '')
z=B[B.x>=14.1]; print('  cuota −3 %',inf(ga(z,z.ap,z.q*.97)),'| media peor',inf(ga(z,z.ap+.5,z.q)),'| al cierre',inf(ga(z,z.ci,z.c_mas.fillna(1.9))),'| normal',inf(B.u))
z=A[(A.temp==2021)&(A.x>=14.1)]; print('2021 apertura',inf(z.u))
C=G[G.temp.isin([2022,2023])&G.linea.between(5,16)]; z=C[C.x>=14.1]; print('2022-23 cierre',inf(ga(z,z.linea,z.c_mas.fillna(1.9))),{int(y):inf(ga(w,w.linea,w.c_mas.fillna(1.9))) for y,w in z.groupby('temp')},'| normal',inf(ga(C,C.linea,C.c_mas.fillna(1.9))))
P=pd.read_pickle(V+'/mlb_b2.pkl')[['pk','pm1']]; J=pd.read_pickle(V+'/mlb_ap.pkl'); CO=J[J.f==1].pm.quantile(.95); M=B.merge(P,on='pk'); a,b=M.x>=14.1,M.pm1>=CO; print('las dos previsiones',inf(M[a&b].u),'| solo GFS',inf(M[a&~b].u),'| solo Open-Meteo',inf(M[b&~a].u))
for k in range(4): z=M[a&b]; print('  escalera −',k,round(100*(z.runs>np.floor(z.ap-.5)+.5-k).mean(),1))
