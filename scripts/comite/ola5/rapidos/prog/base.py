import pandas as pd,numpy as np,glob,re
D='/home/user/ag_datos/ola5/rapidos/datos/'
def fam(s):
    s=str(s); s=re.sub(r'[-+]?\d+([.-]\d+)*','#',s); return s
def carga(deps=None,cols=None):
    L=[]
    for f in sorted(glob.glob(D+'20*.parquet')):
        x=pd.read_parquet(f,filters=[('dep','in',deps)] if deps else None,columns=cols)
        for c in x.select_dtypes('category'): x[c]=x[c].astype(str)
        L.append(x)
    d=pd.concat(L,ignore_index=True); return d
