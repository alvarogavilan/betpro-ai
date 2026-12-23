"""NHL dentro del modelo único: qué elige y si es repartido. Uso: nhl.py <pred6.parquet>"""
import sys,os,numpy as np,polars as pl
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','poly_patrones')); from base import est
R=pl.read_parquet(sys.argv[1]).with_columns(t=pl.col('gi')+pl.col('cp').cast(pl.Int64)*60,dep=pl.col('dep').cast(pl.String),mt=pl.col('mt').cast(pl.String),lado=pl.col('lado').cast(pl.String))
k5=.05*pl.col('e')*(1-pl.col('e')); R=R.with_columns(peor=pl.col('pago')/(pl.max_horizontal('e',pl.col('vw').fill_null(pl.col('e')),pl.col('tarde').fill_null(pl.col('e')))+.01+k5)-1)
def s(x,c='ret'):
    if len(x)<8: return f'n {len(x)}'
    a=est(x[c].to_numpy(),x['kid'].to_numpy()); return f'n {a[0]:4} cuota {1/x["e"].mean():.2f} acierto {100*x["pago"].mean():3.0f}% necesita {100*x["c"].mean():3.0f}% ROI {100*a[2]:+6.1f}% z {a[3]:+.2f}'
N=R.filter(pl.col('dep')=='nhl')
for u in(-.02,-.01,0,.01,.02):
    q=N.filter(pl.col('val')>=u).sort(['kid','t','val'],descending=[False,False,True]).unique('kid',keep='first'); print(f'NHL valor ≥{u:+.0%}',s(q),'| peor precio',s(q,'peor')[-20:])
q=N.filter(pl.col('val')>=0).sort(['kid','t','val'],descending=[False,False,True]).unique('kid',keep='first')
for c in('mt','lado'):
    for (k,),x in sorted(q.group_by(c),key=lambda a:-len(a[1])): print(f'  {k:22}',s(x))
print('  antes del partido',s(q.filter(pl.col('cp')<0))); print('  en directo       ',s(q.filter(pl.col('cp')>0)))
for (k,),x in sorted(q.with_columns(m=pl.from_epoch('gi').dt.strftime('%Y-%m')).group_by('m')): print('  ',k,s(x))
print('precio previo medio',q['lp'].mean(),'pagado',q['e'].mean(),'compras $ mediana',q['utot'].median())
# azar: el mejor deporte de los 14 con ≥100 apuestas si cada apuesta queda justo a la par (1.ª versión: salía según el precio y daba 0 %, demasiado blando)
q=R.filter(pl.col('val')>=0).sort(['kid','t','val'],descending=[False,False,True]).unique('kid',keep='first'); d=q['dep'].to_numpy(); e=q['e'].to_numpy(); c=q['c'].to_numpy(); rng=np.random.default_rng(1); D=[k for k in np.unique(d) if (d==k).sum()>=100]
z=lambda y,i:(lambda r:r.mean()/r.std()*len(r)**.5)(y[i]/c[i]-1); idx=[np.where(d==k)[0] for k in D]; real=z(q['pago'].to_numpy(),np.where(d=='nhl')[0]); mx=[max(z((rng.random(len(e))<c).astype(float),i) for i in idx) for _ in range(500)]
print('deportes',len(D),f'z NHL {real:.2f} · azar iguala o supera {100*np.mean(np.array(mx)>=real):.1f} %')
