"""B. Uso: ronda2_b.py <mlb_ap.pkl.todos> <dir gefs> <dir mlb_gfs>"""
import sys,json,numpy as np,pandas as pd
T=pd.read_pickle(sys.argv[1]); T=T[(T.tipo=='R')&T.ab&(T.sched_ent!=7)].copy(); g=T.groupby(['venue','mes','temp']).w_temp.agg(['sum','count']).reset_index(); N={}
for (v,m),x in g.groupby(['venue','mes']):
    for y in range(2010,2027): p=x[x.temp<y]; N[v,m,y]=p['sum'].sum()/p['count'].sum() if p['count'].sum()>=15 else np.nan
ga=lambda d,l,q:np.where(d.runs<l,q-1,np.where(d.runs>l,-1.,0))
def tx(u): u=np.asarray(u,float); u=u[~np.isnan(u)]; return f'n {len(u):4d} ac {100*(u>0).sum()/max(1,(u!=0).sum()):4.1f}% ROI {100*u.mean():+5.1f}% z {u.mean()/(u.std()/len(u)**.5):+.2f}' if len(u)>9 else f'n {len(u)}'
C={k.split('|')[0]:v[0] for k,v in json.load(open(sys.argv[2]+'/mlb1.json')).items()}; O=[]
for nom,ys,f in(('GEFS 2011-19',range(2011,2020),C),('GFS 2021, 24-26',(2021,2024,2025,2026),{k:v for y in(2021,2024,2025,2026) for k,v in json.load(open(f'{sys.argv[3]}/{y}.json')).items()})):
    G=T[T.temp.isin(ys)].copy(); G['T']=[f.get(str(i),np.nan) for i in G.pk]; G['nor']=[N.get(q,np.nan) for q in zip(G.venue,G.mes,G.temp)]; G['e']=G['T']-G.w_temp; s=G.groupby(['venue','temp']).e.agg(['sum','count']); t=s.groupby('venue').sum()
    G['ses']=[(t.loc[v,'sum']-s.loc[(v,y),'sum'])/(t.loc[v,'count']-s.loc[(v,y),'count']) if t.loc[v,'count']>s.loc[(v,y),'count'] else 0. for v,y in zip(G.venue,G.temp)]; G['x']=G['T']-G.ses-G.nor; A=G[G.ap.between(5,16)&G.x.notna()].copy(); A['q']=A.qu.fillna(1.89); z=A[A.x<=-14.1]; O.append(A)
    print(f'\n### {nom}: ≤ −14,1 °F → Menos a la apertura {tx(ga(z,z.ap,z.q))} | todos {tx(ga(A,A.ap,A.q))}\n cierre {tx(ga(z,z.ci,z.q))} | media peor {tx(ga(z,z.ap-.5,z.q))} | carreras − apertura {(z.runs-z.ap).mean():.2f} | la línea se mueve {(z.ci-z.ap).mean():.2f}\n',{int(y):tx(ga(w,w.ap,w.q)) for y,w in z.groupby('temp')},'\n cortes',{c:tx(ga(w,w.ap,w.q)) for c in(8,10,12,16,18) for w in[A[A.x<=-c]]})
A=pd.concat(O); z=A[A.x<=-14.1]; print('\nTOTAL',tx(ga(z,z.ap,z.q)))
