import sys; sys.path.insert(0,'/home/user/ag_datos/ola5/rapidos/prog')
from base import *
f=pd.read_parquet(D+'_fotos.parquet'); f['gap']=f.gap.fillna(10)
f['dur']=np.where(f.gap>10.6,np.minimum(f.gap,45),np.minimum(f.gap,2.6*f.est))
dur=f.set_index('t').dur
def tipo(mn,nom):
    a=re.split(r' vs | at | @ | v ',nom)
    for t in a:
        t=t.strip()
        if t: mn=mn.replace(t,'T')
    for t in a:
        for p in reversed(t.strip().split(' ')):
            if len(p)>3: mn=mn.replace(p,'T'); break
    mn=re.sub(r'[+-]?\d+(\.\d+)?','#',mn); return re.sub(r'T( T)+','T',mn).strip()
NUM=re.compile(r'[+-]?\d+(?:\.\d+)?')
L=[]; nl=0
for p in sorted(glob.glob(D+'20*.parquet')):
    x=pd.read_parquet(p); x['dur']=x.t.map(dur); x['falt']=(x.inicio-x.t).dt.total_seconds()/60
    x=x[(x.falt>=x.dur+1)&(x.falt<=85)]
    for c in x.select_dtypes('category'): x[c]=x[c].astype(str)
    L.append(x)
d=pd.concat(L,ignore_index=True); del L
e=d.groupby('ev').agg(ini=('inicio','last'),); d['ini']=d.ev.map(e.ini)
d['falt']=(d.ini-d.t).dt.total_seconds()/60; d=d[d.falt>=d.dur+1]
g=d.groupby('ev').t; d['tu']=g.transform('max'); d['tp']=g.transform('min')
u=d[d.t==d.tu].copy(); q=d[(d.t==d.tp)&(d.falt>=35)][['cid','back','lay','vb','falt']].rename(columns={'back':'back0','lay':'lay0','vb':'vb0','falt':'falt0'})
q=q.drop_duplicates('cid'); u=u.drop_duplicates('cid').merge(q,on='cid',how='left')
k=u[['mn','nombre']].drop_duplicates(); k['tipo']=[tipo(a,b) for a,b in zip(k.mn,k.nombre)]
u=u.merge(k,on=['mn','nombre']); u['liga']=u.comp.str.split('/').str[3]
# línea: número del mercado (del lado de la selección si es hándicap)
def lin(cs,cn,mn):
    if cs in('over','under'):
        m=NUM.findall(mn); return float(m[-1]) if m else np.nan
    m=re.findall(r'(?<![\w])[+-]\d+(?:\.\d+)?',cn); return float(m[-1]) if m else np.nan
u['linea']=[lin(a,b,c) for a,b,c in zip(u.cs,u.cn,u.mn)]
u['dia']=u.ini.dt.strftime('%Y-%m-%d'); u['ep']=np.where(u.dia<='2026-12-17','E',np.where(u.dia<='2026-12-24','L','C'))
u['y']=u.res.map({'winner':1.,'loser':0.}); u['p']=(1/u.back+1/u.lay)/2
u.drop(columns=['tu','tp','inicio']).to_parquet(D+'_ult.parquet')
print(len(u),u.groupby(['dep','ep']).ev.nunique().unstack().to_string()); print('falt mediana',u.groupby('dep').falt.median().round(0).to_dict()); print('con foto previa',u.groupby('dep').back0.apply(lambda s:s.notna().mean()).round(2).to_dict()); print(u.y.isna().groupby(u.dep).mean().round(3).to_dict())
