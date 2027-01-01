import numpy as np,pandas as pd
D=pd.read_pickle('/home/user/ag_datos/ncaab_lineas.pkl'); D['d']=pd.to_datetime(D.d); D['L']=pd.to_numeric(D.to,errors='coerce'); D=D[D.L.between(90,200)&D.ph.notna()&D.pa.notna()].sort_values(['d','id']).copy(); D['pts']=D.ph+D.pa; print(len(D),D.groupby('temp').size().to_dict(),'cuota media',pd.to_numeric(D.qo,errors='coerce').median(),pd.to_numeric(D.qu,errors='coerce').median())
g=D.groupby(['temp','d']).L.agg(['sum','size']).reset_index(); g['S']=g.groupby('temp')['sum'].cumsum()-g['sum']; g['N']=g.groupby('temp')['size'].cumsum()-g['size']; g['m']=np.where(g.N>=100,g.S/g.N.clip(lower=1),np.nan); D=D.merge(g[['temp','d','m']],on=['temp','d']); D['A']=D.L-D.m
c=D[~D.neu.astype(bool)].copy(); c['B']=c.L-c.groupby(['temp','h']).L.transform(lambda s:s.shift().rolling(8,min_periods=5).mean()); D=D.merge(c[['id','B']],on='id',how='left')
q=lambda s:(lambda x:x.where(x.between(1.5,2.6),1.909))(pd.to_numeric(s,errors='coerce')); D['qo_'],D['qu_']=q(D.qo),q(D.qu)
def r(d,mas):
    if len(d)<30: return f'n {len(d)}'
    x=pd.Series(np.where(d.pts==d.L,0,np.where((d.pts>d.L)==mas,(d.qo_ if mas else d.qu_)-1,-1.)),d.index); m=x.mean(); return f'n {len(x):5d} ROI {100*m:+5.1f}% z {m*len(x)/np.sqrt(((x-m).groupby(d.d).sum()**2).sum()):+.2f}'
E=D[D.temp.between(2009,2016)]; S=D[D.temp.between(2017,2020)]
for n,col,C in(('A','A',(12,16,20)),('B','B',(6,9,12))):
    for k in C:
        print(n,f'≥ +{k} Menos',r(E[E[col]>=k],False),'|',r(S[S[col]>=k],False)); print(n,f'≤ −{k} Más  ',r(E[E[col]<=-k],True),'|',r(S[S[col]<=-k],True))
