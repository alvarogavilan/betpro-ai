"""Examen D. Uso: calor.py <mlb_ap.pkl.todos> <dir gefs>"""
import sys,json,numpy as np,pandas as pd
T=pd.read_pickle(sys.argv[1]); T=T[(T.tipo=='R')&T.ab&(T.sched_ent!=7)].copy(); g=T.groupby(['venue','mes','temp']).w_temp.agg(['sum','count']).reset_index(); N={}
for (v,m),x in g.groupby(['venue','mes']):
    for y in range(2010,2020): p=x[x.temp<y]; N[v,m,y]=p['sum'].sum()/p['count'].sum() if p['count'].sum()>=15 else np.nan
ga=lambda d,l,q:np.where(d.runs>l,q-1,np.where(d.runs<l,-1.,0))
def inf(u): u=np.asarray(u,float); u=u[~np.isnan(u)]; return f'n {len(u):4d} ac {100*(u>0).sum()/max(1,(u!=0).sum()):4.1f}% ROI {100*u.mean():+5.1f}% z {u.mean()/(u.std()/len(u)**.5):+.2f}' if len(u)>9 else f'n {len(u)}'
for k in(1,0):
    C=json.load(open(f'{sys.argv[2]}/mlb{k}.json')); G=T[T.temp.between(2010,2019)].copy(); G['T']=[C.get(f'{i}|{k}',[np.nan])[0] for i in G.pk]; G['nor']=[N.get(q,np.nan) for q in zip(G.venue,G.mes,G.temp)]; G['e']=G['T']-G.w_temp; s=G.groupby(['venue','temp']).e.agg(['sum','count']); t=s.groupby('venue').sum()
    G['ses']=[(t.loc[v,'sum']-s.loc[(v,y),'sum'])/max(1,t.loc[v,'count']-s.loc[(v,y),'count']) if t.loc[v,'count']>s.loc[(v,y),'count'] else 0. for v,y in zip(G.venue,G.temp)]; G['x']=G['T']-G.ses-G.nor; A=G[G.ap.between(5,16)].copy(); A['q']=A.qo.fillna(1.89)
    print(f'\n===== pasada 00 UTC de {k} día(s) antes · con dato {G["T"].notna().mean():.3f} · corr con la oficial {G["T"].corr(G.w_temp):.3f} · error medio {(G["T"]-G.ses-G.w_temp).abs().mean():.1f} °F')
    for c in(10,12,14.1,16,18): z=A[A.x>=c]; print(f'  ≥{c:4} a la apertura',inf(ga(z,z.ap,z.q)),'<<< PRINCIPAL' if c==14.1 and k==1 else '')
    z=A[A.x>=14.1]; print('  cuota −3 %',inf(ga(z,z.ap,z.q*.97)),'| media carrera peor',inf(ga(z,z.ap+.5,z.q)),'| al cierre',inf(ga(z,z.ci,z.q)),'| 2 carreras menos a 1,43',inf(ga(z,z.ap-2,1.43)),'| todos los partidos',inf(ga(A,A.ap,A.q))); print('  carreras − apertura',round((z.runs-z.ap).mean(),2),'| la línea se mueve',round((z.ci-z.ap).mean(),2)); print('  ',{int(y):inf(ga(w,w.ap,w.q)) for y,w in z.groupby('temp')}); print('   2011-15',inf(ga(z[z.temp<=2015],z[z.temp<=2015].ap,z[z.temp<=2015].q)),'| 2016-19',inf(ga(z[z.temp>=2016],z[z.temp>=2016].ap,z[z.temp>=2016].q)))
    r=A.w_temp-A.nor; z=A[r>=14.1]; print('  comparación, temperatura MEDIDA ≥14,1',inf(ga(z,z.ap,z.q)))
