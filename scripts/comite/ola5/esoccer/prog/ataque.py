import re;src=open('/home/user/ag_datos/ola5/esoccer/prog/diciembre.py').read()
import numpy as np,pandas as pd
from scipy.stats import skellam
x=pd.read_pickle('/home/user/ag_datos/ola5/esoccer/datos/x.pkl')
exec(src[src.index('def indice'):src.index('def informe')])
x['par2']=(x.tot%2==0).astype(float);x['pp']=.5+.5*np.exp(-2*x.mu);x['pareja']=['|'.join(sorted(t)) for t in zip(x.h,x.a)]
e=x[(x.src=='esportsbattle')&(x.dur==8)].copy();y=e.dia.str[:4]
e['ep']=np.where(e.ori==1,'2026 dic',np.where(y<='2024','2022-24',np.where(y=='2025','2025','2026 ene-jul')))
# índice móvil: cada trimestre, con el año anterior
e['i']=np.nan
for q in pd.period_range('2022Q3','2026Q4',freq='Q'):
    a,b=str(q.start_time.date()),str(q.end_time.date());t=e[(e.dia<a)&(e.dia>=str((q.start_time-pd.Timedelta(days=365)).date()))&(e.N>=30)]
    if len(t)<2000: continue
    ix,bs=indice(t);w=(e.dia>=a)&(e.dia<=b);e.loc[w,'i']=((e.h[w].map(ix)+e.a[w].map(ix))/2)
c=e[(e.ep=='2025')].i.quantile([1/3,2/3,.9]).values;print('cortes 2025',c.round(3));e['g']=np.where(e.i.isna(),-1,np.digitize(e.i,c))
def li(v,d): 
    me=v.mean();s=np.sqrt((pd.Series(v.values-me,index=d.values).groupby(level=0).sum()**2).sum())/len(v);return me,s
def tabla(q,cols):
    for k,z in q.groupby(cols):
        E,s=li(z.E,z.dia);P,sp=li(z.par2,z.dia);print(k,f'n={len(z)} empate {E:.3f}±{1.645*s:.3f} poisson {z.p.mean():.3f} exc {E/z.p.mean():.2f} | par {P:.3f}±{1.645*sp:.3f}')
print('TODOS');tabla(e[e.N>=30],['ep']);print('POR ÍNDICE');tabla(e[(e.g>=0)&(e.N>=30)],['g','ep'])
print('otras ligas dic');tabla(x[x.ori==1],['src','dur'])
d=pd.read_pickle('/home/user/ag_datos/esoccer/d2.pkl');d['par2']=(d.R%2==0)*1.;print('par con TODOS los resultados de dic',d.groupby(['src','dur']).par2.agg(['mean','size']).round(3).to_string())
q=e[(e.ori==1)&(e.g>=2)];print('\nATAQUE dic, índice alto n',len(q),'parejas',q.pareja.nunique())
v=q.groupby('pareja').agg(n=('E','size'),E=('E','sum'),p=('p','sum'));v['x']=v.E-v.p;v=v.sort_values('x',ascending=False);print(v.head(8).round(1).to_string())
j=pd.concat([q[['h','E','p']].set_axis(['k','E','p'],axis=1),q[['a','E','p']].set_axis(['k','E','p'],axis=1)]).groupby('k').agg(n=('E','size'),E=('E','sum'),p=('p','sum'));j['x']=j.E-j.p;j=j.sort_values('x',ascending=False);print(j.head(10).round(1).to_string())
for n,w in {'todo':q,'sin 5 parejas':q[~q.pareja.isin(v.index[:5])],'sin 3 jugadores':q[~(q.h.isin(j.index[:3])|q.a.isin(j.index[:3]))],'sin 5 días':q[~q.dia.isin((q.E-q.p).groupby(q.dia).sum().nlargest(5).index)]}.items(): print(n,len(w),'real',round(w.E.mean(),3),'poisson',round(w.p.mean(),3))
e.to_pickle('/home/user/ag_datos/ola5/esoccer/datos/e.pkl')
