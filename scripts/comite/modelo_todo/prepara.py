"""Tabla de apuestas posibles (foto × lado) de todos los deportes. Uso: python3 prepara.py <dir release poly-patrones> <salida.parquet>"""
import sys,os,glob,polars as pl,numpy as np
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','poly_patrones')); import base
D,O=sys.argv[1:3]; M=base.mercados(D); P=[]
for f in sorted(glob.glob(D+'/foto_*.parquet')):
    F=pl.read_parquet(f)
    if 'run' not in F.columns: F=F.with_columns(run=pl.lit(0))
    B=base.largas(F,M).drop('us','v','run','fee'); P.append(B.with_columns(pl.col(pl.Float64).cast(pl.Float32),pl.col('dep','dep0','serie','mt','lado').cast(pl.Categorical)))
    print(os.path.basename(f),B.height,flush=True)
B=pl.concat(P,how='vertical_relaxed'); B.write_parquet(O); print(B.shape,B.schema)
