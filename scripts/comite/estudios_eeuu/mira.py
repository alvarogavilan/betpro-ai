from comun import *
c=cfb(); c['I']=(c['T']-c.H.abs())/2; B=pd.read_pickle(AD+'mapa/base.pkl'); B=B[B.liga=='college-football'].drop_duplicates('id').set_index('id'); g=c.gid.astype(str)
for k in('to','toap','sp','cto','tipo'): c['b_'+k]=g.map(B[k])
k=c[~c.fh&~c.fa&(c.I<=7)&(c.temp>=2020)]
print(k[['D','noml','nomv','T','ctot','b_toap','H','chl','ph','pa','nb','book','hconf']].to_string())
s=c[(c.fh!=c.fa)&(c.I<=7)&(c.temp>=2020)]; print(s.groupby('temp').agg(n=('T','size'),nb=('nb','median'),hay_ct=('ctot','count'),ap=('b_toap','count'),conap=('uO','mean')).round(2).to_string())
