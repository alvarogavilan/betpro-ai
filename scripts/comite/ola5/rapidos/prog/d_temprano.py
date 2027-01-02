import sys; sys.path.insert(0,"/home/user/ag_datos/ola5/rapidos/prog")
from util import *
lg=lambda p:np.log(p/(1-p)); net=lambda q:1+(q-1)*(1-COM)
u=cargar(); z=pd.read_parquet(D+'_apert.parquet'); u=u.merge(z,on='cid'); print('con precio temprano',len(u),'h mediana',u.h.median(),u.groupby('dep').ev.nunique().to_dict())
u=u[u.h>=5]; u['pA']=(1/u.backA+1/u.layA)/2
ok=(u.vbA>=5)&u.backA.between(1.01,60)
u['g0']=np.where(u.y.isna(),np.nan,np.where(u.y==1,net(u.backA)-1,-1)); u['g']=np.where(u.y.isna(),np.nan,np.where(u.y==1,net(u.back)-1,-1))
sp=u.groupby('mid').p.transform('sum'); u['clv']=np.where((u.nsel<=3)&(sp.between(.85,1.3)),u.p/sp*net(u.backA)-1,np.nan)
h=u[u.cs.isin(['home','away'])].copy(); h['rol']=h.cs
a=pd.concat([u,h],ignore_index=True); a=a[(a.nsel<=3)]
R=[]
def mide(nom,x,g):
    for k in (['dep','tipo','rol'],['dep','liga','tipo','rol']):
        for key,w in x[x[g].notna()].groupby(k):
            E=w[w.ep=='E'];L=w[w.ep=='L']
            if E.ev.nunique()<30 or L.ev.nunique()<20: continue
            R.append((nom,'|'.join(key),*z_ev(E,g),*z_ev(L,g),w[w.ep!='C'].clv.mean()))
mide('D temprano',a[(a.vbA>=5)&a.backA.between(1.01,60)],'g0')
d=lg(a.p.clip(.003,.997))-lg(a.pA.clip(.003,.997)); b=(a.vb>=5)&a.back.between(1.01,60)
for t in (.1,.25): mide(f'D2 seguir {t}',a[b&(d>=t)],'g'); mide(f'D2 contra {t}',a[b&(d<=-t)],'g')
r=pd.DataFrame(R,columns='regla celda rE nE zE rL nL zL clv'.split()); r.to_csv('/home/user/ag_datos/ola5/rapidos/salidas/d.csv',index=False)
print('variantes',r.regla.value_counts().to_dict()); print(r.groupby('regla')[['rE','rL','clv']].median().round(3).to_string())
print('PASAN');print(r[(r.zE>=1)&(r.zL>=1)].round(3).to_string())
q=r[r.regla=='D temprano'].sort_values('clv',ascending=False); print('mejor valor de cierre'); print(q.head(14)[['celda','nE','nL','rE','rL','clv']].round(3).to_string())
