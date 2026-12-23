"""Examen del modelo congelado con partidos posteriores a su entrenamiento. Regla única: NHL, valor previsto ≥ 0, primera foto de cada partido.
Uso: python3 examen.py <largas.parquet nuevo> [desde AAAA-MM-DD]   (largas.parquet se hace con extraer.py + prepara.py)"""
import sys,os,json,numpy as np,polars as pl,lightgbm as lgb
from datetime import datetime,timezone
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+'/../poly_patrones'); from base import est
J=json.load(open(H+'/modelo_congelado.json')); m=lgb.Booster(model_file=H+'/modelo_congelado.txt')
desde=int(datetime.fromisoformat(sys.argv[2]).replace(tzinfo=timezone.utc).timestamp()) if len(sys.argv)>2 else J['ultimo']+1
B=pl.read_parquet(sys.argv[1]).filter((pl.col('gi')>=desde)&(pl.col('e')>=.05)&(pl.col('e')<.95)&pl.col('pago').is_not_null()&pl.col('ret').is_not_null()&(pl.col('dep').cast(pl.String)=='nhl'))
r=lambda b:(pl.col('e')-pl.col(b)).alias(f'd_{b}'); T=pl.col('gi')+pl.col('cp').cast(pl.Int64)*60
B=B.with_columns(*[r(b) for b in('lp','p10','p60','p360','p1440','popen','pgi')],hora=T//3600%24,dia=(pl.col('gi')//86400+3)%7,t=T,imb10=(pl.col('in10')-pl.col('out10'))/(pl.col('in10')+pl.col('out10')+1),
  imb60=(pl.col('in60')-pl.col('out60'))/(pl.col('in60')+pl.col('out60')+1),rango=pl.col('hi60')-pl.col('lo60'),*[pl.col(c).cast(pl.String).replace_strict(d,default=None,return_dtype=pl.Int32).alias('k_'+c) for c,d in J['codigos'].items()])
e=B['e'].to_numpy().astype(float); p=1/(1+np.exp(-(np.log(e/(1-e))+m.predict(B.select(J['rasgos']).cast(pl.Float32).to_numpy(),raw_score=True))))
B=B.with_columns(val=pl.Series(p)/pl.col('c')-1,peor=pl.max_horizontal('e',pl.col('vw').fill_null(pl.col('e')),pl.col('tarde').fill_null(pl.col('e')))+.01+.05*pl.col('e')*(1-pl.col('e')))
q=B.filter(pl.col('val')>=0).sort(['kid','t','val'],descending=[False,False,True]).unique('kid',keep='first'); print('partidos NHL',B['kid'].n_unique(),'apuestas',len(q))
if len(q)<100 and len(sys.argv)<4: print('Aún no llega a 100: no se mira la ganancia.'); sys.exit()
for n,c in(('precio pagado','c'),('peor precio de los 2 min siguientes','peor')):
    a=est((q['pago']/q[c]-1).to_numpy(),q['kid'].to_numpy()); print(f"{n:36} n {a[0]} acierto {100*q['pago'].mean():.0f}% ROI {100*a[2]:+.1f}% z {a[3]:+.2f}")
