"""E y F. Uso: ronda3.py <mlb_ap.pkl.todos> <dir gefs> <dir trara>"""
import sys,json,numpy as np,pandas as pd
P=pd.read_pickle(sys.argv[1]); P=P[(P.tipo=='R')&P.ab&(P.sched_ent!=7)&P.v_azimut.notna()].copy(); g,t=sys.argv[2:4]; O=[]; VI=set(json.load(open(t+'/mlb_vistos.json')))
def tx(u): u=np.asarray(u,float); u=u[~np.isnan(u)]; return f'n {len(u):4d} ac {100*(u>0).sum()/max(1,(u!=0).sum()):4.1f}% ROI {100*u.mean():+5.1f}% z {u.mean()/(u.std()/len(u)**.5):+.2f}' if len(u)>9 else f'n {len(u)}'
def raro(G,c):   # lo de ese campo y mes en los otros años
    s=G.groupby(['venue','mes','temp'])[c].agg(['sum','count']); m=s.groupby(['venue','mes']).sum(); k=pd.MultiIndex.from_frame(G[['venue','mes']]); k2=pd.MultiIndex.from_frame(G[['venue','mes','temp']]); a=m.reindex(k).values-s.reindex(k2).values; return G[c]-np.where(a[:,1]>=15,a[:,0]/np.maximum(a[:,1],1),np.nan)
T0={k.split('|')[0]:v[0] for k,v in json.load(open(g+'/mlb1.json')).items()}; W0={k.split('|')[0]:v for k,v in json.load(open(t+'/mlb_uv.json')).items()}; W1=json.load(open(t+'/mlb_n.json'))
for nom,ys in(('2011-19',range(2010,2020)),('2021 y 24-26',(2021,2024,2025,2026))):
    G=P[P.temp.isin(ys)].copy(); i=G.pk.astype(str)
    if nom=='2011-19': f=lambda k:[T0.get(k,np.nan),*W0.get(k,[np.nan]*2)]
    else: f=lambda k:(lambda v:[v[0]*1.8+32,v[1],v[2]])(W1.get(k,[np.nan]*3))
    G[['Tp','u','v']]=[f(k) for k in i]; a=np.radians(G.v_azimut); G['fu']=G.u*np.sin(a)+G.v*np.cos(a); print(nom,len(G),'con dato',G.fu.notna().mean().round(3),'corr con el viento oficial hacia fuera',round(G.fu.corr(G.of_out),2)); G['dw'],G['dt']=raro(G,'fu'),raro(G,'Tp'); G['I']=3*G.dw+.33*G.dt; G['per']=nom; O.append(G[G.ap.between(5,16)&G.I.notna()&(G.temp>2010)])
A=pd.concat(O); a=A[A.per=='2011-19']; hi,lo=a.I.quantile(.95),a.I.quantile(.05); print('desv viento raro',a.dw.std().round(1),'cortes índice',round(lo,1),round(hi,1))
def ga(d,l,mas): z=(d.runs-l)*(1 if mas else -1); q=(d.qo if mas else d.qu).fillna(1.89); return np.where(l.isna(),np.nan,np.where(z>0,q-1,np.where(z<0,-1.,0)))
for n,k,mas in(('E1 fuera ≥10 → Más',A.dw>=10,1),('E2 dentro ≥10 → Menos',A.dw<=-10,0),('F1 índice alto → Más',A.I>=hi,1),('F2 índice bajo → Menos',A.I<=lo,0)):
    z=A[k]; print(f'\n### {n}: TOTAL {tx(ga(z,z.ap,mas))} | todos {tx(ga(A,A.ap,mas))}\n  ',{p:tx(ga(w,w.ap,mas)) for p,w in z.groupby('per')},'\n   sin Wrigley',tx(ga(z[z.venue!=17],z.ap[z.venue!=17],mas)),'| cierre',tx(ga(z,z.ci,mas)),'| la línea se mueve',round((z.ci-z.ap).mean(),2),'| carreras − apertura',round((z.runs-z.ap).mean(),2)); print('  ',{int(y):tx(ga(w,w.ap,mas)) for y,w in z.groupby('temp')}); w=z[(z.per=='2011-19')&~z.pk.astype(str).isin(VI)]; print('   TROZO NUEVO 2011-19 (no visto):',tx(ga(w,w.ap,mas)),'| una carrera más segura a 1,60',tx(np.where((w.runs-(w.ap+(-1 if mas else 1)))*(1 if mas else -1)>0,.6,np.where(w.runs==w.ap+(-1 if mas else 1),0,-1.))))
