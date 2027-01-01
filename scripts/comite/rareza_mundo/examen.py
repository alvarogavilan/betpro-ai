"""Uso: examen.py <carpeta> <base.pkl> <T.pkl> <lin.pkl> [ciego]   Sin «ciego» solo enseña ENTRENO y ELEGIR."""
import sys,numpy as np,pandas as pd
D=sys.argv[1]; CIEGO='ciego' in sys.argv; A=pd.read_pickle(D+'/clima.pkl')
b=pd.read_pickle(sys.argv[2]); b=b[b.dep=='soccer'].set_index('id'); T=pd.read_pickle(sys.argv[3]); L=pd.read_pickle(sys.argv[4]).drop_duplicates('EVENT_ID').set_index('EVENT_ID')
def asi(m,q):   # m = margen a favor de la apuesta; líneas de cuarto = media apuesta
    r=np.where(m>.3,q-1,np.where(m>.1,(q-1)/2,np.where(m>-.1,0,np.where(m>-.3,-.5,-1.)))); return np.where(np.isnan(m)|~(q>1),np.nan,r)
e=A[A.src=='espn']; x=b.loc[~b.index.duplicated()].reindex(e.key); g=(x.ph+x.pa).values; to=x.to.values; bien=(x.qo>1)&(x.qu>1)&((1/x.qo+1/x.qu).between(1,1.2)); Q=lambda c:np.where(bien,x[c],np.nan)
hb=(x.qh>1)&(x.qa>1)&((1/x.qh+1/x.qa).between(1,1.2)); E=pd.DataFrame(dict(g=g,to=to,qo=Q('qo'),qu=Q('qu'),sp=np.where(hb,x.sp,np.nan),qh=np.where(hb,x.qh,np.nan),mar=(x.ph-x.pa).values),index=e.index)
e=A[A.src=='fd']; x=T.loc[e.key.astype(T.index.dtype)]; F=pd.DataFrame(dict(g=x.g.values,to=2.5,qo=x.c_mas.values,qu=x.c_menos.values,sp=x.c_ahl.values,qh=x.c_ah_loc_o.values,mar=(x.gl-x.gv).values),index=e.index)
e=A[A.src=='au']; x=L.loc[e.key.astype(int)]; c=lambda q:1+(q-1)*.95; G=pd.DataFrame(dict(g=(x.gh+x.ga).values,to=x.t1_LIN.values,qo=c(x.t1_oA).values,qu=c(x.t1_oB).values,sp=np.nan,qh=np.nan,mar=np.nan),index=e.index)
A=A.join(pd.concat([E,F,G])); A['mas']=asi((A.g-A.to).values,A.qo.values); A['menos']=asi((A.to-A.g).values,A.qu.values); A['loc']=asi((A.mar+A.sp).values,A.qh.values)
A['masP'],A['menosP']=asi((A.g-A.to-.5).values,A.qo.values),asi((A.to-.5-A.g).values,A.qu.values)
A['po']=(1/A.qo)/(1/A.qo+1/A.qu); A['esp']=np.nan
for au,m in ((0,A.src!='au'),(1,A.src=='au')):
    for lg in ([None] if not au else ['AFL','NRL']):
        k=m&A.po.notna()&A.g.notna()&((A.liga==lg) if lg else True); M=np.c_[np.ones(k.sum()),A.to[k],A.po[k],A.to[k]*A.po[k]]; A.loc[k,'esp']=M@np.linalg.lstsq(M,A.g[k],rcond=None)[0]
A['res']=A.g-A.esp; A['d']=A.t.dt.date
LG=sorted(A[A.src!='au'].liga.unique()); rng=np.random.default_rng(20261231); CER=set(rng.permutation(LG)[:len(LG)//2]); y=A.t.dt.year; au=A.src=='au'
A['f']=np.where(au,np.where(y<=2022,'ENTRENO',np.where(y<=2024,'ELEGIR','CIEGO-años')),np.where(A.liga.isin(CER),'CIEGO-ligas',np.where(y<=2023,'ENTRENO',np.where(y==2024,'ELEGIR','CIEGO-años'))))
import cortes as K
R=K.reglas(A); A.to_pickle(D+'/exam.pkl')
def z(r,d):
    k=r.notna(); r,d=r[k],d[k]; n=len(r)
    if n<5: return n,np.nan,np.nan
    m=r.mean(); s=(r-m).groupby(d).sum(); return n,100*m,m*n/np.sqrt((s**2).sum()) if (s**2).sum()>0 else np.nan
fm=lambda t:f'{t[0]:5d} {t[1]:+6.1f}% z{t[2]:+.2f}'
if __name__=='__main__':
    print('ligas abiertas',len(LG)-len(CER),'cerradas',len(CER)); print(A.f.value_counts().to_dict(),'con total',int(A.menos.notna().sum())); V=['ENTRENO','ELEGIR']+(['CIEGO-ligas','CIEGO-años'] if CIEGO else [])
    base=A[(~au)&A.f.isin(V)]; print('referencia fútbol Menos',fm(z(base.menos,base.d)),'Más',fm(z(base.mas,base.d)),'local',fm(z(base['loc'],base.d)))
    for nm,(m,l) in R.items():
        o=[]; ok=1
        for f in V:
            s=A[m&(A.f==f)]; t=z(s[l],s.d); o.append(f'{f} {fm(t)}'); ok&=(f not in('ENTRENO','ELEGIR')) or (t[1]>0 and t[2]>=1)
        s=A[m&A.f.isin(V)]; r=z(s.res,s.d); print(f'{"PASA" if ok else "  - "} {nm:26s}',' | '.join(o),f'| goles {r[1]/100:+.2f} (z {r[2]:+.1f})')
