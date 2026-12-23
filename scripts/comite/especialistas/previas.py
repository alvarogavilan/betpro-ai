"""Compras de tomador antes del inicio, compactas. Uso: previas.py <mercados.parquet> <ops.tsv.gz> <salida.parquet>"""
import sys,os; os.environ['POLARS_MAX_THREADS']='1'
import polars as pl
M,F,O=sys.argv[1:4]
m=pl.read_parquet(M).filter(pl.col('partido')&pl.col('gi').is_not_null()).select('mid','gi')
d=pl.read_csv(F,separator='\t',has_header=False,quote_char=None,new_columns='t mid op bs p sh w rol'.split(),schema_overrides={'column_1':pl.Int64,'column_2':pl.Int32,'column_3':pl.Int8,'column_5':pl.Float32,'column_6':pl.Float32},ignore_errors=True)
d=d.filter((pl.col('rol')=='T')&pl.col('p').is_between(.02,.98)).join(m,on='mid').filter(pl.col('t')<pl.col('gi'))
b=pl.col('bs')=='B'
d.select('mid',t=pl.col('t').cast(pl.Int32),s=pl.when(b).then(pl.col('op')).otherwise(1-pl.col('op')).cast(pl.Int8),e=pl.when(b).then(pl.col('p')).otherwise(1-pl.col('p')),sh='sh',w=pl.col('w').str.slice(1).str.to_integer(base=16,strict=False)).drop_nulls().unique().write_parquet(O,compression='zstd')
