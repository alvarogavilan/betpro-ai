"""C) Partidos en Polymarket: comprar entre 24 h y 10 min antes y vender en directo (foto cada 10 min, ejecución real en los dos sentidos)."""
import glob,sys,numpy as np,polars as pl; sys.path.insert(0,'/home/user/betpro-ai/scripts/comite/poly_patrones'); from base import mercados
P='/home/user/ag_datos/recorrido/poly/fotos'; M=mercados(P).select('mid','kid','dep','mt','gi','r0','r1','L0','L1'); SAL=(1.5,2,3,5); out=[]
for f in sorted(glob.glob(P+'/foto_*.parquet')):
    F=pl.read_parquet(f,columns=['mid','cp','e0','e1']).join(M,on='mid').sort('mid','cp')
    for s in(0,1):
        X=F.select('mid','kid','dep','mt','gi','cp',e=pl.col(f'e{s}'),v=1-pl.col(f'e{1-s}'),pago=pl.col(f'r{s}'),lado=pl.col(f'L{s}'))
        for t0 in(-1440,-360,-60):
            E=X.filter((pl.col('cp')==t0)&pl.col('e').is_between(.02,.20)).select('mid','kid','dep','mt','gi','pago','lado',e0='e')
            if not len(E): continue
            Y=X.filter(pl.col('cp')>t0).select('mid','cp','v').join(E.select('mid','e0'),on='mid').filter(pl.col('v').is_not_null())
            A=[Y.filter(pl.col('v')>=k*pl.col('e0')).group_by('mid').agg(pl.col('v').sort_by('cp').first().alias(f'x{k}')) for k in SAL]
            A.append(Y.filter(pl.col('cp')<=-10).group_by('mid').agg(pl.col('v').sort_by('cp').last().alias('pre')))
            A.append(Y.filter(pl.col('cp')<=60).group_by('mid').agg(pl.col('v').sort_by('cp').last().alias('min60')))
            for a in A: E=E.join(a,on='mid',how='left')
            out.append(E.with_columns(t0=pl.lit(t0)))
D=pl.concat(out).to_pandas(); D.to_parquet('/home/user/ag_datos/recorrido/partidos.parquet'); print(len(D))
