import pandas as pd,numpy as np,math
from math import erfc,sqrt
T=pd.read_pickle('T_betfair.pkl'); pd.set_option('display.width',250); pd.set_option('display.max_colwidth',70)
T['cand']=(T.roiT>0)&(T.roiE>0)&(T.zT>1)&(T.zE>1)&(T.pT>=15)&(T.pE>=15)
T['p']=[.5*erfc(z/sqrt(2)) if z==z and p>=40 else np.nan for z,p in zip(T.zC,T.pC)]
q=T.p.dropna().sort_values(); m=len(T); bh=[(i+1)*.1/m for i in range(len(q))]; print('variantes',m,'con ciego>=40',len(q),'z>1.65:',(T.zC[T.pC>=40]>1.65).sum(),'esperadas azar',round(.05*len(q),1),'BH pasa',(q.values<=np.array(bh)).any(),'p min',q.iloc[0])
v=['fam','regla','pT','roiT','zT','pE','roiE','zE','pC','nC','roiC','zC','cuota']
print(T[T.cand][v].round(3).to_string(index=False)); print('\nmejores en ciego'); print(T[T.pC>=40].sort_values('zC',ascending=False).head(12)[v].round(3).to_string(index=False))
print('\nfamilia 1 y 2 ciego'); print(T[T.fam.str[0].isin(['1','2'])&T.regla.str.contains('viento>=1|lluvia>=|Marvel')][['regla','pC','roiC','zC']].round(3).to_string(index=False))
print(T[T.fam=='5 derivados'].groupby(T.regla.str.contains('a favor'))[['roiT','roiE','roiC']].median())
D=pd.read_pickle('ctx.pkl'); 
for lg in('AFL','NRL'):
    d=D[lg]
    for n,k in(('jor<4',d.jor<4),('jor 4-7',d.jor.between(4,7))):
        x=d[k]
        for a,y in x.groupby('anio'):
            for m in(1,60):
                z=y[y[f't{m}_LIN'].notna()]; r=np.where(z[f't{m}_wA']==0,(z[f't{m}_oB']-1)*.95,-1); print(lg,n,a,f'-{m}min','n',len(z),'Menos ROI',round(r.mean(),3),'error med',round((z.gh+z.ga-z[f't{m}_LIN']).mean(),2),end=' | ')
            print()
