"""¿Cuánta gente gana? Carteras con ≥50 mercados previos al partido, apostando lo mismo en cada uno, comisión incluida. Uso: cuantos.py <dir salida de analiza.py>"""
import sys,polars as pl
N=pl.read_parquet(sys.argv[1]+'/notas.parquet',columns=['w','e','res','gi','usd']).filter(pl.col('e').is_between(.05,.95)).with_columns(r=pl.col('res')/(pl.col('e')+.05*pl.col('e')*(1-pl.col('e')))-1)
c=1782864000  # 1/7/2026
g=N.group_by('w').agg(n=pl.len(),r=pl.col('r').mean(),n1=(pl.col('gi')<c).sum(),r1=pl.col('r').filter(pl.col('gi')<c).mean(),n2=(pl.col('gi')>=c).sum(),r2=pl.col('r').filter(pl.col('gi')>=c).mean())
x=g.filter(pl.col('n')>=50); print('carteras ≥50',len(x),'ganan',round(100*(x['r']>0).mean(),1),'% · ≥500:',len(y:=x.filter(pl.col('n')>=500)),'ganan',round(100*(y['r']>0).mean(),1),'%')
z=g.filter((pl.col('n1')>=50)&(pl.col('n2')>=50)); a=z.filter(pl.col('r1')>0); b=z.filter(pl.col('r1')<=0); print('con ≥50 en cada mitad',len(z),'· ganaban antes de julio',len(a),'y siguen ganando',round(100*(a['r2']>0).mean(),1),'% · perdían',len(b),'y luego ganan',round(100*(b['r2']>0).mean(),1),'%')
