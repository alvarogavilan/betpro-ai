import pandas as pd,numpy as np
from math import erfc,sqrt
T=pd.read_pickle('T_poly.pkl'); d=pd.read_pickle('poly.pkl'); pd.set_option('display.width',250); pd.set_option('display.max_colwidth',60)
v=['regla','pT','roiT','zT','pE','roiE','zE','pC','roiC','zC','cost']
print(T[T.cand][v].round(3).to_string(index=False)); ok=T.pC>=40
T['p']=[.5*erfc(z/sqrt(2)) if z==z and p>=40 else np.nan for z,p in zip(T.zC,T.pC)]; q=T.p.dropna().sort_values().values
print('ciego>=40',ok.sum(),'z>1.65',(T.zC[ok]>1.65).sum(),'azar',.05*ok.sum(),'BH',any(q[i]<=(i+1)*.1/len(T) for i in range(len(q))),q[:3])
print(T[T.pC>=15].sort_values('zC',ascending=False).head(14)[v].round(3).to_string(index=False))
x=d[(d.g=='rugby union')&d.q.str.contains('draw',case=False)&(d.lab=='No')]; print('rugby empate No: n',len(x),'fallos',(x.w==0).sum(),x.f[x.w==0].tolist(),'precio',x.c.mean())
x=d[(d.g=='criquet')&d.t10]; print(x[x.l==0].groupby('f')[['ret','c','w']].mean(), x.s.value_counts().head(8).to_dict())
print(d[(d.g=='rugby union')].q.sample(5,random_state=1).tolist()); y=d[(d.g=='criquet')&(d.mt=='moneyline')]; print('lado1/2',y.groupby(['f','l']).ret.agg(['mean','size']))
