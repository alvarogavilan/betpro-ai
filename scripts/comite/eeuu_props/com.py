import pandas as pd,numpy as np,pickle
def carga(l):
    d=pd.read_csv(f'pares_{l}.csv.gz',low_memory=False,dtype={'e':str,'quien':str,'prov':str}); d['quien']=d.quien.fillna('')
    p=pd.read_csv(f'part_{l}.csv',dtype={'e':str,'h':str,'a':str}); d=d.merge(p.drop(columns='t'),on='e'); d=d[d.temp!=1]
    R=pickle.load(open(f'res_{l}.pkl','rb'))
    d['y']=[R.get(k) for k in zip(d.e,d.quien,d.tipo)]
    d['lo']=d.lo.astype(str).str.replace('+','',regex=False); d['lv']=d.lv.astype(str).str.replace('+','',regex=False)
    for c in('lo','oo','ou','lv','vo','vu'): d[c]=pd.to_numeric(d[c],errors='coerce')
    d['f']=d.t.str[:10]
    m=1/d.oo+1/d.ou; d=d[d.ou.isna()|((m>1.01)&(m<1.2))]   # pares mal emparejados fuera
    m=1/d.vo+1/d.vu; d.loc[~((m>1.01)&(m<1.2)),['vo','vu']]=np.nan
    return d,R
def gan(y,L,c,lado):
    g=np.where(lado=='o',y>L,y<L); return np.where(y==L,0.,np.where(g,c-1,-1.))
def z(x,e):
    x=np.asarray(x,float); 
    if len(x)<2: return len(x),np.nan,np.nan
    m=x.mean(); s=pd.Series(x-m).groupby(np.asarray(e)).sum(); v=np.sqrt((s**2).sum())/len(x)
    return len(x),m,(m/v if v>0 else np.nan)
def fila(d,F,lado,c=('lo','oo','ou')):
    """d con fase; devuelve por fase n,roi,z; el ciego 'C' solo si se pide"""
    r=[]
    for f in F:
        q=d[d.fase==f]; p=q[c[1] if lado=='o' else c[2]]
        r+=list(z(gan(q.y.values,q[c[0]].values,p.values,lado),q.e.values))
    return r
