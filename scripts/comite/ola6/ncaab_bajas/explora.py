# solo cobertura y calidad de la línea; ninguna ganancia
import pandas as pd,numpy as np
b=pd.read_pickle('/home/user/ag_datos/mapa/base.pkl'); w=b[b.liga=='wnba'].copy(); print(w.columns.tolist()); w['t']=pd.to_datetime(w.t,utc=True); w['y']=w.t.dt.year
print(w.groupby('y')[['to','sp','qo','qh','too','spo'] if 'too' in w else ['to','sp']].count().T)
for L in('ncaab','ncaaw'):
    D=pd.read_pickle(f'/home/user/datos_bh/{L}.pkl'); D=D[D.to.notna()&D.ph.notna()]
    D['eT']=D.ph+D.pa-D.to; D['eH']=D.ph-D.pa+D.sp; D['mv']=(D.to-D.too).abs()
    print(L); print(D.groupby('temp').agg(n=('eT','size'),sdT=('eT','std'),meT=('eT','mean'),sdH=('eH','std'),mH=('eH','mean'),raro=('eT',lambda s:(s.abs()>50).mean()),mv=('mv','mean'),mvmax=('mv','max'),qo_r=('qo',lambda s:s.round(3).ne(1.909).mean())).round(2).to_string())
D=pd.read_pickle('/home/user/datos_bh/ncaaw.pkl'); x=D[D.to.notna()].t.sort_values(); print('mujeres 40/70 %',x.quantile([.4,.7]).values)
x=w[w.to.notna()].t.sort_values(); print('wnba 40/70 %',x.quantile([.4,.7]).values)
# ligas por componentes
D=pd.read_pickle('/home/user/datos_bh/ncaab.pkl')
import scipy.sparse as sp
from scipy.sparse.csgraph import connected_components as cc
for y in(2007,2015,2023,2026):
    d=D[(D.temp==y)&D.conf]; u=sorted(set(d.h)|set(d.a)); i={k:n for n,k in enumerate(u)}; g=sp.coo_matrix((np.ones(len(d)),(d.h.map(i),d.a.map(i))),(len(u),len(u))); n,c=cc(g,False); print(y,len(d),n,sorted(np.bincount(c))[::-1])
