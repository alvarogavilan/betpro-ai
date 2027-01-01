import sys; sys.path.insert(0,'/home/user/ag_datos/ola4/estudios/progs')
from comun import *
# 1 recién llegados NCAAB
N=pd.read_pickle(D+'ncaab_lineas.pkl'); L=pd.concat([N[['temp','h']].rename(columns={'h':'e'}),N[['temp','a']].rename(columns={'a':'e'})]); c=L.groupby(['e','temp']).size().unstack(fill_value=0)
# no aparecer de verdad = menos de 10 partidos; primera temporada con >=10 y nunca antes
pr={e:min([y for y in c.columns if r[y]>=10],default=None) for e,r in c.iterrows()}; nue={(e,y) for e,y in pr.items() if y and y>=2009}
nm=N.drop_duplicates('h',keep='last').set_index('h').hn; print('recién llegados',len(nue),sorted([(y,str(nm.get(e))) for e,y in nue])[:70])
H=[(h,t) in nue for h,t in zip(N.h,N.temp)]; A=[(a,t) in nue for a,t in zip(N.a,N.temp)]; N['nh'],N['na']=H,A; x=N[(N.nh!=N.na)&N.sp.notna()&N.ph.notna()].copy()
m=x.ph-x.pa+x.sp; x['r_f']=liq(np.where(x.nh,m,-m),1.909); x['r_c']=liq(np.where(x.nh,-m,m),1.909); x['ep']=epoca(x.temp,2015,2020); x['d']=x.fecha.dt.date; pa=x.fecha.dt.month>=11
for a,k,f in(('1a NCAAB nuevo a favor','r_f',None),('1b NCAAB nuevo en contra','r_c',None),('1c a favor hasta 31/12','r_f',pa),('1d en contra hasta 31/12','r_c',pa)):
    y=x if f is None else x[f]; prueba(a,y.assign(r=y[k]),0)
# 2-3 NCAAF
C=pd.read_pickle(D+'cfb/base.pkl'); P={1:'ACC',44:'ACC',45:'ACC',2:'B12',3:'B12',4:'B12',5:'B10',52:'B10',53:'B10',6:'SEC',7:'SEC',8:'SEC',9:'PAC',54:'PAC',55:'PAC',10:'AAC',151:'AAC',163:'AAC',164:'AAC',13:'MAC',14:'MAC',15:'MAC',16:'WAC',17:'MWC',149:'MWC',150:'MWC',18:'IND',12:'USA',46:'USA',47:'USA',37:'SUN',167:'SUN',168:'SUN'}
def pc(x):
    try: return P.get(int(x))
    except Exception: return None
C['hp']=C.hconf.map(pc); C['ap']=C.aconf.map(pc); q=pd.concat([C[['temp','h','hp']].set_axis(['t','e','p'],axis=1),C[['temp','a','ap']].set_axis(['t','e','p'],axis=1)]); F=q.groupby(['e','t']).p.agg(lambda s:s.mode().iloc[0] if s.notna().mean()>.5 else None)
F={k:(v if isinstance(v,str) else None) for k,v in F.items()}; nm=C.drop_duplicates('h',keep='last').set_index('h').noml
n2={(e,t) for (e,t),p in F.items() if p and t>2006 and (e,t-1) in F and not F[(e,t-1)]}; n3={(e,t) for (e,t),p in F.items() if p and t>2006 and F.get((e,t-1)) and F[(e,t-1)]!=p}
print('nuevos FBS',len(n2),sorted([(t,str(nm.get(e))) for e,t in n2])); print('cambian',len(n3),sorted([(t,str(nm.get(e)),F[(e,t)]) for e,t in n3]))
C['m']=C.ph-C.pa+C.hl; C=C[C.m.notna()&C.hp.notna()&C.ap.notna()].copy(); C['d']=C.t.dt.date
for S,a,b,ic,nom in((n2,2014,2019,False,'2'),(n3,2012,2022,True,'3')):
    h=np.array([(e,t) in S for e,t in zip(C.h,C.temp)]); aa=np.array([(e,t) in S for e,t in zip(C.a,C.temp)]); k=h!=aa
    if ic: k&=(C.hp==C.ap).values&(C.hp!='IND').values
    x=C[k].copy(); hh=h[k]; x['ep']=epoca(x.temp,a,b); qh=x.dqh.where(x.dqh.between(1.6,2.4)&(x.dhl==x.hl),1.909); qa=x.dqa.where(x.dqa.between(1.6,2.4)&(x.dhl==x.hl),1.909)
    prueba(nom+' a favor del nuevo',x.assign(r=liq(np.where(hh,x.m,-x.m),np.where(hh,qh,qa))),0); prueba(nom+' en contra del nuevo',x.assign(r=liq(np.where(hh,-x.m,x.m),np.where(hh,qa,qh))),0)
