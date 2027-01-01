exec(open('ronda2.py').read().split("# informativo por minuto")[0].replace('print(','(lambda *a,**k:None)('))
S['a2']=(S.trio>=1.79)&(S.pm>=1.54); K['a2']=(K.trio>=1.79)&(K.pm>=1.54)
def pend(d):
    X=np.c_[np.ones(len(d)),d.trio,d.pm]; z=d.z.clip(-30,30); co,*_=np.linalg.lstsq(X,z,rcond=None); e=z-X@co; se=np.sqrt(e.var()*np.diag(np.linalg.inv(X.T@X))); return co[1],se[1],co[2],se[2],len(d)
for nom,D in (('SBR ≤2014',S[S.temp<=2014]),('SBR 2015-17',S[S.temp.between(2015,2017)]),('SBR 2018-21',S[S.temp>=2018]),('SBR todo',S),('Kalshi',K[K.trio.notna()&K.pm.notna()&K.z.notna()])):
    D=D[~D.a2]; a,b=pend(D[D.amar<=10]),pend(D[D.amar>10]); print(f'{nom:12s} sin A2: trío ≤10 {a[0]:+.2f}±{a[1]:.2f} (n {a[4]}) | >10 {b[0]:+.2f}±{b[1]:.2f} (n {b[4]}) | z dif {(a[0]-b[0])/np.hypot(a[1],b[1]):+.2f} || ritmo/modelo ≤10 {a[2]:+.2f}±{a[3]:.2f}, >10 {b[2]:+.2f}±{b[3]:.2f}')
A2=pd.concat([x[x.a2][C] for x in(S,K)]); A2=A2[A2.u.notna()]; print('A2 por diferencia al descanso:')
for lo,hi in((0,3),(4,6),(7,10),(11,14),(15,60)): g=A2[A2.amar.between(lo,hi)]; print(f'  {lo}-{hi}',tx(est(g.u,g.fecha)))
import pickle
src=open('ronda2.py').read(); ns=src[src.index('H=pd.read_pickle'):src.index('for k in(8,12,16,20,28):\n')]; exec(ns)
for k in(8,12,16,20,28):
    d=pd.read_pickle(f'tmp/a_{k}.pkl'); d=d[d.f<3]; d['ml']=[ML.get((k,i),np.nan) for i in d.id]; d['z']=d.id.map(H.ph+H.pa)-d.ml; d=d[d.z.notna()&(d.z.abs()<60)]
    print('min',k,{('ENT','ELE')[f-1]:(len(g),'media %+.2f trío %+.2f±%.2f'%(g.z.mean(),np.polyfit(g.tr,g.z,1)[0],g.z.std()/g.tr.std()/len(g)**.5)) for f,g in d.groupby('f')})
