"""Regla sencilla sacada del modelo: en directo, comprar el lado que se desploma (último precio → precio pagado). Una apuesta por partido (la primera). Uso: desplome.py <pred6.parquet>"""
import sys,os,numpy as np,polars as pl
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','poly_patrones')); from base import est
R=pl.read_parquet(sys.argv[1]).with_columns(t=pl.col('gi')+pl.col('cp').cast(pl.Int64)*60,dep=pl.col('dep').cast(pl.String),mt=pl.col('mt').cast(pl.String),lado=pl.col('lado').cast(pl.String),caida=pl.col('lp')-pl.col('e'))
k5=.05*pl.col('e')*(1-pl.col('e')); R=R.with_columns(peor=pl.col('pago')/(pl.max_horizontal('e',pl.col('vw').fill_null(pl.col('e')),pl.col('tarde').fill_null(pl.col('e')))+.01+k5)-1).filter(pl.col('cp')>0)
def s(x,c='ret'):
    if len(x)<15: return f'n {len(x)}'
    a=est(x[c].to_numpy(),x['kid'].to_numpy()); return f'n {a[0]:5} cuota {1/x["e"].mean():.2f} ac {100*x["pago"].mean():3.0f}% nec {100*x["c"].mean():3.0f}% ROI {100*a[2]:+6.1f}% z {a[3]:+.2f}'
def una(q): return q.sort(['kid','t','caida'],descending=[False,False,True]).unique('kid',keep='first')
fresco=pl.col('age')<=900
for nm,q in(('NHL',R.filter(pl.col('dep')=='nhl')),('NHL sin operaciones viejas (último precio ≤15 min)',R.filter((pl.col('dep')=='nhl')&fresco))):
    print('==',nm)
    for lo,hi in((-.02,.02),(.02,.05),(.05,.1),(.1,.15),(.15,.25),(.25,.6)):
        x=una(q.filter((pl.col('caida')>=lo)&(pl.col('caida')<hi)&(pl.col('lp')>=.6))); print(f'  venía ≥0,60 y cae {lo:+.2f} a {hi:+.2f}',s(x),'| peor',s(x,'peor')[-19:])
print('== Cae ≥0,10 viniendo de ≥0,75, todos los deportes')
q=una(R.filter((pl.col('caida')>=.1)&(pl.col('lp')>=.75)&fresco))
for (d,),x in sorted(q.group_by('dep'),key=lambda a:-len(a[1])):
    if len(x)>=60: print(f'  {d:13}',s(x),'| peor',s(x,'peor')[-19:])
x=q.filter(pl.col('dep')=='nhl')
for (k,),y in sorted(x.group_by('mt'),key=lambda a:-len(a[1])): print('   NHL',k,s(y))
for (k,),y in sorted(x.with_columns(m=pl.from_epoch('gi').dt.strftime('%Y-%m')).group_by('m')): print('   NHL',k,s(y))
