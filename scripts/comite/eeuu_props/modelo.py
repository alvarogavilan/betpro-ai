"""Familia C: modelo propio frente a la cuota. modelo.py liga corteE corteL [ciego]
Rasgos solo con partidos anteriores del jugador (cualquier temporada en los datos). LightGBM con base = logit de la probabilidad sin margen."""
import sys; from com import *; import lightgbm as lgb
l,c1,c2=sys.argv[1:4]; CI='ciego' in sys.argv
d,R=carga(l); d=d[d.y.notna()&d.lo.notna()&d.oo.notna()&d.ou.notna()].drop_duplicates(['e','prov','tipo','quien','lo']).copy()
if l.startswith('mlb'): d=d[[R.get((e,q,'tit'),1) is not False for e,q in zip(d.e,d.quien)]]
# historial de cada (quien,tipo)
p=pd.read_csv(f'part_{l}.csv',dtype=str); tt=dict(zip(p.e,p.t)); tmp=dict(zip(p.e,p.temp)); vis=dict(zip(p.e,p.a)); loc=dict(zip(p.e,p.h))
H={}
tipos=set(d.tipo)
for (e,q,tp),v in R.items():
    if tp in tipos and tmp.get(e)!='1' and isinstance(v,(int,float)) : H.setdefault((q,tp),[]).append((tt[e],e,float(v)))
for v in H.values(): v.sort()
ju=pd.read_csv(f'jug_{l}.csv.gz',dtype=str); eq=dict(zip(zip(ju.e,ju.quien),ju['eq'])); pos=dict(zip(ju.quien,ju['pos']))
# concedido por rival: media de y por (rival,tipo) relativo al jugador
import bisect
def rasg(e,q,tp,t,L):
    v=H.get((q,tp),[]); i=bisect.bisect_left(v,(t,)); a=np.array([x[2] for x in v[max(0,i-40):i]])
    if len(a)==0: return [0]+[np.nan]*8
    w=.85**np.arange(len(a))[::-1]; m=(a*w).sum()/w.sum(); s=a.std()+.5
    return [len(a),(m-L)/s,(a.mean()-L)/s,np.mean(a[-5:]>L),np.mean(a[-10:]>L),np.mean(a>L),(np.median(a)-L)/s,(a[-1]-L)/s,s/(L+1)]
X=np.array([rasg(*k) for k in zip(d.e,d.quien,d.tipo,d.t,d.lo)])
cols=['n','ew','me','h5','h10','h40','med','ult','cv']
F=pd.DataFrame(X,columns=cols,index=d.index)
F['tipo']=d.tipo.astype('category').cat.codes; F['L']=d.lo; F['po']=(1/d.oo)/(1/d.oo+1/d.ou); F['mar']=1/d.oo+1/d.ou
te=[eq.get((e,q)) or q[1:] for e,q in zip(d.e,d.quien)]
d['equipo']=te; F['casa']=[1 if loc[e]==x else 0 for e,x in zip(d.e,te)]
riv=[vis[e] if loc[e]==x else loc[e] for e,x in zip(d.e,te)]
# lo que concede el rival frente a la linea, solo pasado
d['res']=(d.y-d.lo)/(d.lo+1); d['riv']=riv
g=d.sort_values('t'); by=g.groupby(['riv','tipo','e'],sort=False).res.mean().reset_index(); by['t']=by.e.map(tt); by=by.sort_values('t')
by['conc']=by.groupby(['riv','tipo']).res.transform(lambda s:s.shift().rolling(12,min_periods=3).mean())
F['conc']=d[['riv','tipo','e']].merge(by[['riv','tipo','e','conc']],on=['riv','tipo','e'],how='left').conc.values
F['pos']=pd.Series([pos.get(q) for q in d.quien],index=d.index).astype('category').cat.codes
d['fase']=np.where(d.f<c1,'E',np.where(d.f<c2,'L','C')); Y=np.where(d.y>d.lo,1,np.where(d.y==d.lo,.5,0)); base=np.log(F.po/(1-F.po))
par=dict(objective='cross_entropy',learning_rate=.03,num_leaves=15,min_child_samples=300,feature_fraction=.7,bagging_fraction=.7,bagging_freq=1,lambda_l2=20,verbose=-1,seed=1,num_threads=2)
def aj(tr,te):
    b=lgb.train(par,lgb.Dataset(F[tr],Y[tr],init_score=base[tr]),150); r=b.predict(F[te],raw_score=True)+base[te]; return 1/(1+np.exp(-r))
E=(d.fase=='E').values; Lm=(d.fase=='L').values; C=(d.fase=='C').values
d['pm']=np.nan
fE=np.sort(d.f[E].unique()); cs=[fE[int(len(fE)*k/5)] for k in(2,3,4)]+['9']
for a,b in zip(cs[:-1],cs[1:]): d.loc[E&(d.f>=a)&(d.f<b),'pm']=aj(E&(d.f<a).values,(E&(d.f>=a)&(d.f<b)).values)
d.loc[Lm,'pm']=aj(E,Lm)
if CI: d.loc[C,'pm']=aj(E|Lm,C)
d['evo']=d.pm*d.oo-1; d['evu']=(1-d.pm)*d.ou-1
q=d[d.pm.notna()]
print(l,'por fase',q.groupby('fase').size().to_dict())
for f in 'EL'+('C' if CI else ''):
    x=q[q.fase==f]; pb=(1/x.oo)/(1/x.oo+1/x.ou); yy=(x.y>x.lo)
    ll=lambda p:-(yy*np.log(p)+(1-yy)*np.log(1-p)).mean()
    print(f,'logloss casa %.5f modelo %.5f'%(ll(pb),ll(x.pm)))
for th in(-.02,0,.02,.04,.08):
    for f in 'EL'+('C' if CI else ''):
        x=q[q.fase==f]; o=x[x.evo>th]; u=x[x.evu>th]
        gg=np.r_[gan(o.y.values,o.lo.values,o.oo.values,'o'),gan(u.y.values,u.lo.values,u.ou.values,'u')]; ee=np.r_[o.e.values,u.e.values]
        n,m,zz=z(gg,ee); print(f'  EV>{th:+.2f} {f} n {n:6d} ({len(o)} mas) ROI {m*100:+6.1f} z {zz:+.1f}')
d.assign(**{c:F[c] for c in cols+['conc','po']}).to_pickle(f'mod_{l}.pkl')
