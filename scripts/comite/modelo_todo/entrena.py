"""Modelo único de todos los deportes. Ver PROTOCOLO.md. Uso: python3 entrena.py <largas.parquet> <dir salida>"""
import sys,os,numpy as np,polars as pl,lightgbm as lgb
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','poly_patrones')); from base import est
A,O=sys.argv[1:3]
B=pl.read_parquet(A).filter((pl.col('e')>=.05)&(pl.col('e')<.95)&pl.col('pago').is_not_null()&pl.col('ret').is_not_null())
ev=B.group_by('kid').agg(pl.col('gi').min()).sort('gi','kid'); n=len(ev); g=ev['gi'].to_numpy(); q=[g[int(n*x)] for x in(.5,.625,.75)]
B=B.join(ev.rename({'gi':'g0'}),on='kid').with_columns(f=pl.when(pl.col('g0')<q[0]).then(0).when(pl.col('g0')<q[1]).then(1).when(pl.col('g0')<q[2]).then(2).otherwise(3))
r=lambda a,b:(pl.col(a)-pl.col(b)).alias(f'd_{b}')
B=B.with_columns(r('e','lp'),r('e','p10'),r('e','p60'),r('e','p360'),r('e','p1440'),r('e','popen'),r('e','pgi'),hora=((pl.col('gi')+pl.col('cp').cast(pl.Int64)*60)//3600%24).cast(pl.Int8),dia=((pl.col('gi')//86400+3)%7).cast(pl.Int8),
  imb10=(pl.col('in10')-pl.col('out10'))/(pl.col('in10')+pl.col('out10')+1),imb60=(pl.col('in60')-pl.col('out60'))/(pl.col('in60')+pl.col('out60')+1),rango=pl.col('hi60')-pl.col('lo60'))
cat=['dep','serie','mt','lado']; B=B.with_columns(pl.col(c).to_physical().cast(pl.Int32).alias('k_'+c) for c in cat)
no={'mid','kid','dep','dep0','serie','mt','lado','gi','g0','pago','ret','c','f','vw','tarde'}; X=[c for c in B.columns if c not in no]
from datetime import datetime,timezone
print('partidos',n,'filas',len(B),'cortes',[datetime.fromtimestamp(int(x),timezone.utc).strftime('%Y-%m-%d') for x in q],'rasgos',X,flush=True)
f=B['f'].to_numpy(); M=B.select(X).cast(pl.Float32).to_numpy(); y=B['pago'].to_numpy().astype(float); e=B['e'].to_numpy().astype(float); off=np.log(e/(1-e)); kid=B['kid'].to_numpy()
w=1/np.bincount(kid)[kid]**.5
ds=lambda k,ref=None: lgb.Dataset(M[f==k],y[f==k],weight=w[f==k],init_score=off[f==k],feature_name=X,categorical_feature=['k_'+c for c in cat],reference=ref,free_raw_data=False)
P=dict(objective='cross_entropy',learning_rate=.03,num_leaves=31,min_data_in_leaf=3000,feature_fraction=.6,bagging_fraction=.5,bagging_freq=1,lambda_l2=50,cat_smooth=200,cat_l2=100,max_bin=127,num_threads=4,seed=7,verbose=-1)
t=ds(0); v=ds(1,t); base=lambda k:-np.average(y[f==k]*np.log(e[f==k])+(1-y[f==k])*np.log(1-e[f==k]),weights=w[f==k])
m=lgb.train(P,t,400,valid_sets=[v],callbacks=[lgb.early_stopping(40,verbose=False)]); raw=m.predict(M,raw_score=True,num_iteration=m.best_iteration); p=1/(1+np.exp(-(off+raw)))
print('árboles',m.best_iteration)
for k,nm in enumerate(['ENTRENO','parada','ELEGIR','CIEGO']):
    z=f==k; print(f'{nm:8} pérdida precio {base(k):.5f} modelo {-np.average(y[z]*np.log(p[z])+(1-y[z])*np.log(1-p[z]),weights=w[z]):.5f}')
print('rasgos que más pesan',sorted(zip(m.feature_importance('gain').round().tolist(),X),reverse=True)[:14])
R=B.select('mid','kid','dep','serie','mt','lado','l','cp','gi','s','e','lp','vw','tarde','c','pago','ret','f').with_columns(p=pl.Series(p),val=pl.Series(p)/pl.col('c')-1); R.filter(pl.col('f')>=1).write_parquet(O+'/pred.parquet'); m.save_model(O+'/modelo.txt')
def elige(k,u,pmin): return R.filter((pl.col('f')==k)&(pl.col('val')>=u)&(pl.col('e')>=pmin)).with_columns(t=pl.col('gi')+pl.col('cp').cast(pl.Int64)*60).sort(['kid','t','val'],descending=[False,False,True]).unique('kid',keep='first',maintain_order=True)
def ln(t,x,c='c'):
    if len(x)<2: print(t,'n',len(x)); return -9
    r=(x['pago']/x[c]-1).to_numpy(); a=est(r,x['kid'].to_numpy()); print(f"{t:34} n {a[0]:6} precio {x['e'].mean():.2f} acierto {100*x['pago'].mean():5.1f}% ROI {100*a[2]:+6.2f}% z {a[3]:+.2f}"); return a[3]
for nm,pm in(('todo',.05),('pocos fallos',.70)):
    best=max(((ln(f'ELEGIR {nm} ≥{u:.0%}',elige(2,u,pm)),u) for u in(.02,.04,.06,.10,.15) if len(elige(2,u,pm))>=200),default=None)
    if not best: print(nm,'sin muestra'); continue
    x=elige(3,best[1],pm); print('  -> umbral',best[1]); ln(f'CIEGO {nm}',x)
    k5=.05*pl.col('e')*(1-pl.col('e')); x=x.with_columns(c2=pl.col('c')+.02,c3=pl.max_horizontal('e',pl.col('vw').fill_null(pl.col('e')),pl.col('tarde').fill_null(pl.col('e')))+.01+k5)
    ln('  pagando 2 cént. más',x,'c2'); ln('  al peor precio de los 2 min sig.',x,'c3'); x.write_parquet(f'{O}/ciego_{nm[:4]}.parquet')
    for (d,),q_ in sorted(x.group_by('dep'),key=lambda a:-len(a[1])):
        if len(q_)>=40: ln('    '+str(d),q_)
print('CIEGO todos los umbrales (solo informativo)')
for u in(.02,.04,.06,.10,.15): ln(f'  todo ≥{u:.0%}',elige(3,u,.05)); ln(f'  pocos fallos ≥{u:.0%}',elige(3,u,.7))
