import pandas as pd,numpy as np
D=pd.read_pickle('L.pkl')
def cons(D,c,out):
    G=D[D[c].notna()].groupby(['dep','id','g'],sort=False)[c].median().reset_index(); G=G.sort_values(['dep','id'])
    d={}
    for k,x in G.groupby(['dep','id'],sort=False): d[k]=(x.g.values,x[c].values)
    r=np.full(len(D),np.nan)
    for i,(a,b,g) in enumerate(zip(D.dep.values,D.id.values,D.g.values)):
        v=d.get((a,b))
        if v is None: continue
        z=v[1][v[0]!=g]
        if len(z)>=3: r[i]=np.median(z)
    D[out]=r
D=D.reset_index(drop=True)
for c,o in(('to','Cto'),('mu','Cmu'),('ph','Cph'),('sp','Csp'),('mus','Cmus')): cons(D,c,o)
D.to_pickle('C.pkl'); print(D.groupby('dep')[['Cto','Cph','Csp']].count())
