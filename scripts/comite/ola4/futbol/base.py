"""Lee todos los CSV de football-data (viejos y nuevos) -> fd.pkl. Uso: base.py"""
import glob,os,re,csv,io
import numpy as np,pandas as pd
O='/home/user/ag_datos/ola4/futbol/'
V=O+'fd_viejo/';N='/home/user/ag_datos/futbol-tiempo/fd/'
F=sorted(glob.glob(V+'*.csv'))+[f for f in sorted(glob.glob(N+'*.csv')) if re.search(r'_\d{4}\.csv$',f)]
X=[]
for f in F:
    raw=open(f,'rb').read()
    try: s=raw.decode('utf-8-sig')
    except: s=raw.decode('latin-1')
    if not s.startswith('Div'): print('malo',f,s[:40]);continue
    r=list(csv.reader(io.StringIO(s)));h=[{'HT':'HomeTeam','AT':'AwayTeam'}.get(c.strip(),c.strip()) for c in r[0]];k=[i for i,c in enumerate(h) if c]
    d=pd.DataFrame([[q[i] if i<len(q) else '' for i in k] for q in r[1:] if len(q)>6 and q[h.index('HomeTeam')]],columns=[h[i] for i in k])
    d=d.loc[:,~d.columns.duplicated()];d['temp']=f[-8:-4];X.append(d)
d=pd.concat(X,ignore_index=True)
def fe(x):
    for p in('%d/%m/%Y','%d/%m/%y'):
        try:return pd.to_datetime(x,format=p)
        except Exception:pass
    return pd.NaT
d['f']=d.Date.map({x:fe(x) for x in d.Date.unique()})
tx={'Div','Date','Time','HomeTeam','AwayTeam','FTR','HTR','Referee','temp','f'}
for c in d.columns:
    if c not in tx:d[c]=pd.to_numeric(d[c],errors='coerce').astype('float32')
d=d.dropna(subset=['f','FTHG','FTAG']).sort_values('f',kind='stable').reset_index(drop=True)
d=d.drop_duplicates(['Div','f','HomeTeam','AwayTeam'])
cov=d.notna().mean();d=d[[c for c in d.columns if c in tx or d[c].notna().sum()>200]]
d.to_pickle(O+'fd.pkl');print(d.shape,d.f.min(),d.f.max());print(d.groupby('temp').size().to_dict())
print(d.groupby('temp')[[c for c in['B365H','B365>2.5','B365AHH','B365AH','BbAv>2.5','BbAvAHH','Avg>2.5','AvgAHH','PSH','BFEH','BFEAHH','PSCH','B365CAHH'] if c in d]].count().to_string())
