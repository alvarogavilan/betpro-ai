import sys; sys.path.insert(0,"/home/user/ag_datos/ola5/rapidos/prog")
from util import *
u=cargar(); u=u[u.y.notna()&(u.ep!='C')]
u['pj']=np.where(u.lay.notna()&u.back.notna(),u.p,np.nan)
s=u.groupby('mid').pj.transform('sum'); ok=u.groupby('mid').pj.transform(lambda s:s.notna().all())
u=u[ok&(u.nsel>1)&(s>.8)&(s<1.35)|(ok&u.tipo.str.contains('at least|nytime|ouble'))]; s=u.groupby('mid').pj.transform('sum')
u['pj']=np.where(u.tipo.str.contains('at least|nytime|ouble'),u.pj,u.pj/s)
u['r']=u.y-u.pj
ha=u[u.cs.isin(['home','away'])].copy(); ha['rol']=ha.cs; a=pd.concat([u,ha])
a['tr']=pd.cut(a.pj,[0,.05,.1,.2,.35,.5,.65,.8,.9,1]).astype(str)
R=[]
for k in (['dep','tipo','rol'],['dep','tipo','rol','tr'],['dep','liga','tipo','rol']):
    for key,x in a.groupby(k):
        if x.ev.nunique()<80: continue
        d,n,z=z_ev(x,'r'); e=z_ev(x[x.ep=='E'],'r'); l=z_ev(x[x.ep=='L'],'r')
        R.append(('|'.join(key),d,n,z,e[2],l[2],x.pj.mean(),(1/x.back).mean()-x.pj.mean()))
r=pd.DataFrame(R,columns='celda dif n z zE zL pj coste'.split()); r.to_csv('/home/user/ag_datos/ola5/rapidos/salidas/a_hechos.csv',index=False)
print(len(r), 'sd de z',r.z.std().round(2),'|z|>3:',(r.z.abs()>3).sum()); q=r[(r.zE*r.zL>0)&(r.z.abs()>2.6)].sort_values('z'); q['celda']=q.celda.str.slice(0,105); print(q.round(3).to_string(index=False))
