"""Cuánto se equivoca la línea por liga: error medio del total y del hándicap, en bruto y dividido por lo que varía el partido (1 = la línea no aporta nada)."""
import pandas as pd, numpy as np
b=pd.read_pickle('/home/user/ag_datos/mapa/base.pkl')
b=b[(b.t>='2023-01-01')&~((b.liga=='nhl')&(b.t<'2023-01-01'))]
b['tot']=b.ph+b.pa; b['dif']=b.ph-b.pa
r=[]
for (d,l),g in b.groupby(['dep','liga']):
    if d=='soccer': continue
    x=g[g.to.notna()&g.tot.notna()]; s=g[g.sp.notna()&g.dif.notna()]
    if len(x)<60: continue
    e=x.tot-x.to; es=s.dif+s.sp
    r.append((l,len(x),x.tot.mean(),e.mean(),e.mean()/(e.std()/len(x)**.5),e.abs().mean(),e.std()/x.tot.std(),e.abs().mean()/x.tot.mean(),es.std()/s.dif.std(),(x.tot<x.to).mean()))
R=pd.DataFrame(r,columns='liga n total sesgo z error_medio ruido_rel error_pct handicap_rel menos'.split()).sort_values('ruido_rel',ascending=False)
print(R.round(3).to_string(index=False))
