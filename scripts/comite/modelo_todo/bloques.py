"""Repite el examen en 6 épocas: cada una la predice un modelo entrenado SIN ella (mismos ajustes, 55 árboles). No es orden cronológico: sirve para ver si un hallazgo se repite.
Uso: python3 bloques.py <largas.parquet> <dir salida>"""
import sys,os,numpy as np,polars as pl,lightgbm as lgb
H=os.path.dirname(os.path.abspath(__file__)); s=open(H+'/entrena.py').read(); s=s.replace('dirname(os.path.abspath(__file__))',"dirname(H+'/x')"); a,b=s.index('ds=lambda'),s.index("P=dict("); fin=s.index('t=ds(0)')
exec(s[:a]); exec(s[b:fin])
q6=[g[min(int(n*x/6),n-1)] for x in range(1,6)]; bl=np.searchsorted(q6,B['g0'].to_numpy(),side='right'); raw=np.zeros(len(y))
for k in range(6):
    z=bl!=k; t=lgb.Dataset(M[z],y[z],weight=w[z],init_score=off[z],feature_name=X,categorical_feature=['k_'+c for c in cat]); m=lgb.train(P,t,55); raw[~z]=m.predict(M[~z],raw_score=True)
p=1/(1+np.exp(-(off+raw)))
B.select('mid','kid','dep','serie','mt','lado','l','cp','gi','s','e','lp','age','utot','p60','p360','vw','tarde','c','pago','ret').with_columns(p=pl.Series(p),val=pl.Series(p)/pl.col('c')-1,f=pl.Series(bl)).write_parquet(O+'/pred6.parquet')
print('cortes',[datetime.fromtimestamp(int(x),timezone.utc).strftime('%Y-%m-%d') for x in q6])
