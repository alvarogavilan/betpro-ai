"""¿Algún deporte gana en ELEGIR y también en CIEGO? Mismo modelo, umbral 2 %, una apuesta por partido. Uso: por_deporte.py <pred.parquet>"""
import sys,os,polars as pl
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','poly_patrones')); from base import est
R=pl.read_parquet(sys.argv[1]).with_columns(t=pl.col('gi')+pl.col('cp').cast(pl.Int64)*60)
k5=.05*pl.col('e')*(1-pl.col('e')); R=R.with_columns(peor=pl.col('pago')/(pl.max_horizontal('e',pl.col('vw').fill_null(pl.col('e')),pl.col('tarde').fill_null(pl.col('e')))+.01+k5)-1)
def s(x,c='ret'):
    if len(x)<20: return f'n {len(x):4}'+' '*22
    a=est(x[c].to_numpy(),x['kid'].to_numpy()); return f'n {a[0]:4} acierto {100*x["pago"].mean():3.0f}% {100*a[2]:+6.1f}% z {a[3]:+.2f}'
for nm,pm in(('todo',.05),('precio ≥0,70',.70),('precio ≥0,60, antes de empezar',-.6)):
    q=R.filter((pl.col('val')>=.02)&(pl.col('e')>=abs(pm))); q=q.filter(pl.col('cp')<0) if pm<0 else q
    q=q.sort(['f','kid','t','val'],descending=[False,False,False,True]).unique(['f','kid'],keep='first',maintain_order=True)
    print('==',nm); print(f"{'':12} {'parada (visto)':38} {'ELEGIR':38} {'CIEGO':38} CIEGO al peor precio")
    for d in ['TODOS']+q.group_by('dep').len().sort('len',descending=True)['dep'].cast(pl.String).to_list()[:13]:
        x=q if d=='TODOS' else q.filter(pl.col('dep').cast(pl.String)==d); print(f'{d:12} '+' '.join(f'{s(x.filter(pl.col("f")==k)):38}' for k in(1,2,3)),s(x.filter(pl.col('f')==3),'peor'))
x=R.filter((pl.col('val')>=.02)&(pl.col('e')>=.7)&(pl.col('dep').cast(pl.String)=='esports')&(pl.col('f')==3)).sort('kid','t').unique('kid',keep='first')
print(x.group_by('serie','mt').agg(pl.len(),pl.col('pago').mean(),pl.col('e').mean()).sort('len',descending=True).head(8)); print('días distintos',x.select((pl.col('gi')//86400).n_unique()).item())
