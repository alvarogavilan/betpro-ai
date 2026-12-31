"""Anexo F1. Uso: anexo_f1.py <mlb_ap.pkl.todos> <dir gefs> <dir trara>"""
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
    G[['Tp','u','v']]=[f(k) for k in i]; a=np.radians(G.v_azimut); G['fu']=G.u*np.sin(a)+G.v*np.cos(a); print(nom,len(G),'con dato',G.fu.notna().mean().round(3),'corr con el viento oficial hacia fuera',round(G.fu.corr(G.of_out),2)); G['dw'],G['dt']=raro(G,'fu'),raro(G,'Tp'); G['I']=3*G.dw+.33*G.dt; G['per']=nom; G['fup']=G.fu; O.append(G[G.ap.between(5,16)&G.I.notna()&(G.temp>2010)])
A=pd.concat(O); a=A[A.per=='2011-19']; hi,lo=a.I.quantile(.95),a.I.quantile(.05); print('desv viento raro',a.dw.std().round(1),'cortes índice',round(lo,1),round(hi,1))
def ga(d,l,mas): z=(d.runs-l)*(1 if mas else -1); q=(d.qo if mas else d.qu).fillna(1.89); return np.where(l.isna(),np.nan,np.where(z>0,q-1,np.where(z<0,-1.,0)))

B=A.copy(); B['u']=ga(B,B.ap,1); B['d']=B.fecha_l.astype(str) if 'fecha_l' in B else B.fecha.astype(str); k=B.I>=hi; S=B[k]
def zd(x): h=x.groupby('d').u.agg(['sum','count']); r=h['sum'].sum()/h['count'].sum(); return round(r/(np.sqrt(((h['sum']-r*h['count'])**2).sum())/h['count'].sum()),2)
print('F1',tx(S.u)); q=S.qo.notna(); print('1. con cuota de apertura real',tx(S.u[q]),'media',round(S.qo.mean(),3),'| sin ella',tx(S.u[~q])); print('2. z por día',zd(S),'días',S.d.nunique()); w=S[S.dt<14.1]; print('3. sin los del calor activo',tx(w.u),'| solo viento (calor raro < 5 °F)',tx(S.u[S.dt<5]),'| los del calor activo',tx(S.u[S.dt>=14.1])); print('4. media carrera peor',tx(ga(S,S.ap+.5,1)),'| 3 % menos de cuota',round((np.where(S.u>0,S.u*.97-.03,S.u)).mean()*100,1))
g=S.groupby('d').u.sum().sort_values(); v=S.groupby('v_nombre').u.agg(['sum','size']).sort_values('sum'); print('5. sin 5 mejores días',tx(S.u[~S.d.isin(g.index[-5:])]),'| sin mejor campo',v.index[-1],tx(S.u[S.v_nombre!=v.index[-1]]),'| días verdes',(g>0).sum(),'rojos',(g<0).sum(),'máx/día',S.groupby('d').size().max()); print(v.tail(6).round(1).to_dict('index'),v.head(4).round(1).to_dict('index'))
rg=np.random.default_rng(2); u=B.u.values; kk=k.values; m=B.groupby(['venue','mes','per']).ngroup().values; ix=[np.where(m==i)[0] for i in np.unique(m)]; ix=[i for i in ix if kk[i].sum()]; c=[sum(u[rg.choice(i,kk[i].sum(),replace=False)].sum() for i in ix)/kk.sum() for _ in range(2000)]; print('6. azar: media',round(np.mean(c)*100,1),'supera',round(np.mean(np.array(c)>=S.u.mean())*100,2),'%')
def ant(G,c):
    s=G.groupby(['venue','mes','temp'])[c].agg(['sum','count']).reset_index(); o={}
    for (a,b),x in s.groupby(['venue','mes']):
        for y in x.temp: p=x[x.temp<y]; o[a,b,y]=p['sum'].sum()/p['count'].sum() if p['count'].sum()>=15 else np.nan
    return G[c]-np.array([o.get(z,np.nan) for z in zip(G.venue,G.mes,G.temp)])
for p,x in B.groupby('per'): J=3*ant(x,'fu')+.33*ant(x,'Tp'); print('7. normal solo con años anteriores,',p,tx(x.u[J>=hi]))
ba=lambda d:np.ceil(d.ap+.5)-.5
print('escalera (Más, línea base − p): señal / todos',{p:(round((S.runs>ba(S)-p).mean()*100,1),round((B.runs>ba(B)-p).mean()*100,1)) for p in range(4)}); R=S[S.per!='2011-19']; print('  2021-26',{p:(round((R.runs>ba(R)-p).mean()*100,1)) for p in range(4)}); print('por mes',{int(a):tx(b) for a,b in S.u.groupby(S.mes)}); print('apuestas por año 2021-26',S[S.temp>=2021].groupby('temp').size().to_dict(),'por mes',S[S.temp>=2021].groupby('mes').size().to_dict()); print('cortes',{c:tx(B.u[B.I>=c]) for c in(20,25,35,40,50)})
Q=B.I<=lo; UU=ga(B,B.ap,0); print('F2 informativo z por día',zd(B[Q].assign(u=UU[Q])),tx(UU[Q]))
B.to_pickle(t+'/f1.pkl')
