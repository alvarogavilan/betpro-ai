import polars as pl, glob
L=[]
for f in sorted(glob.glob('ops/ops_*.gz')):
    try:
        d=pl.read_csv(f,separator='\t',has_header=False,new_columns=['t','m','lado','op','p','n','w','rol'],schema_overrides={'column_1':pl.Int64,'column_2':pl.Int64},infer_schema_length=1000)
    except pl.exceptions.NoDataError: continue
    d=d.filter(pl.col('rol')=='T').with_columns(pl.col('p').cast(pl.Float32),pl.col('n').cast(pl.Float32),pl.col('lado').cast(pl.Int8),(pl.col('op')=='B').alias('b')).select('t','m','lado','b','p','n')
    L.append(d)
D=pl.concat(L).unique().sort('m','t'); print(D.shape, D['m'].n_unique()); D.write_parquet('ops.parquet')
