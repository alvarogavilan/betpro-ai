"""H: inventario de preguntas no ligadas a un partido que puedan influir en el deporte (fichajes, entrenadores, lesiones, retiradas…). Solo cuenta lo que hay."""
import polars as pl,sys; sys.path.insert(0,'/home/user/ag_datos/ola4/polymarket'); from comun4 import *
M=pl.read_parquet(P+'/mercados.parquet').filter(~pl.col('partido')).with_columns(x=(pl.col('t').fill_null('')+' '+pl.col('q').fill_null('')).str.to_lowercase())
O=set(pl.concat([pl.read_parquet(f,columns=['mid']) for f in __import__('glob').glob(T+'/op/fut_*.parquet')])['mid'].unique().to_list())
K={'entrenadores (despido o fichaje)':r'\b(head coach|next coach|manager|coach fired|fired|sacked|hired)\b','fichajes y traspasos':r'\b(transfer|traded|trade deadline|sign with|signs with|sign for|join|next team|next club|free agen)','lesiones y vueltas':r'\b(injur|return from|return by|play in the|miss the)','retiradas':r'\bretire','sanciones':r'\b(suspend|suspension|banned|ban)\b','sorteo de novatos (draft)':r'\bdraft|first overall|1st overall','premios':r'\b(mvp|ballon|award|rookie of|golden|heisman)'}
print('preguntas que no son de un partido:',M.height)
for k,r in K.items():
    a=M.filter(pl.col('x').str.contains(r)); b=a.filter(pl.col('mid').is_in(list(O))); print(f'{k:34s} mercados {a.height:6d} · eventos {a["ev"].n_unique():5d} · con operaciones desde oct-2025 {b.height:6d} · volumen mediano {b["v"].median()} · ejemplos: {a.sort("v",descending=True)["q"].head(3).to_list()}')
