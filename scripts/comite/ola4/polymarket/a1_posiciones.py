"""A1: de las posiciones publicadas (pos_AAAA-MM) a (1) sumas por monedero, mes utilizable, deporte y familia y (2) primeras compras de cada lado.
No se guarda ninguna dirección: el seudónimo de 12 hex pasa a entero."""
import polars as pl, sys, os, subprocess, datetime as dt, glob
sys.path.insert(0,'/home/user/betpro-ai/scripts/comite/poly_patrones'); from base import mercados
P='/home/user/ag_datos/recorrido/poly/fotos'; T='/tmp/claude-0/s/121186258727/scratchpad/polyola4'; os.makedirs(T+'/st',exist_ok=True)
U='https://github.com/alvarogavilan/betpro-ai/releases/download/poly-operaciones/'
fm=f'{T}/M.parquet'
if not os.path.exists(fm):
    M=mercados(P)
    mt=pl.col('mt')
    fam=pl.when(mt.is_in(['moneyline']) ).then(pl.lit('gan')).when(mt.str.contains('total|corners')).then(pl.lit('tot')).when(mt.str.contains('spread|handicap')).then(pl.lit('han')).otherwise(pl.lit('resto'))
    C=pl.concat([pl.scan_parquet(f).filter(pl.col('cp')==-10).select('mid',cie='lp').collect() for f in sorted(glob.glob(P+'/foto_*.parquet'))]).unique('mid')
    M=M.with_columns(fam=fam).join(C,on='mid',how='left'); M.write_parquet(fm,compression='zstd')
M=pl.read_parquet(fm,columns=['mid','kid','dep','fam','gi','r0','r1','cie'])
INI=int(dt.datetime(2025,10,1,tzinfo=dt.timezone.utc).timestamp())
meses=['2024-%02d'%i for i in range(1,13)]+['2025-%02d'%i for i in range(1,13)]+['2026-%02d'%i for i in range(1,13)]
cols=['w','mid','cash','fees','stake','h0','h1','n','tn','mn','tfb0','pb0','bq0','tfb1','pb1','bq1','t0']
for m in meses:
    if os.path.exists(f'{T}/st/st_{m}.parquet'): continue
    f=f'{T}/pos.gz'; subprocess.run(['curl','-sfL','-o',f,U+f'pos_{m}.tsv.gz'],check=True)
    d=pl.read_csv(f,separator='\t',has_header=False,new_columns=cols,schema_overrides=dict(w=pl.String,mid=pl.Int32,tfb0=pl.Int64,tfb1=pl.Int64,t0=pl.Int64,cash=pl.Float64,fees=pl.Float64,stake=pl.Float64,h0=pl.Float64,h1=pl.Float64,n=pl.Int64,tn=pl.Float64,mn=pl.Float64,pb0=pl.Float64,bq0=pl.Float64,pb1=pl.Float64,bq1=pl.Float64))
    os.remove(f); tot=d.height
    d=d.filter(pl.col('stake')>=5).join(M,on='mid').with_columns(w=pl.col('w').str.slice(1).str.to_integer(base=16,dtype=pl.Int64),
        pnl=pl.col('cash')-pl.col('fees')+pl.col('h0')*pl.col('r0')+pl.col('h1')*pl.col('r1'))
    u=pl.from_epoch(pl.col('gi')+2*86400,time_unit='s').dt
    d=d.with_columns(um=(u.year().cast(pl.Int32)*12+u.month()),   # mes (año*12+mes) tras cuyo final ya se puede usar: se usa si um < mes de elección
        uno=pl.col('tfb0').is_null()!=pl.col('tfb1').is_null(), lado=pl.when(pl.col('tfb0').is_not_null()).then(0).otherwise(1).cast(pl.Int8),
        tf=pl.coalesce('tfb0','tfb1'))
    cl=pl.when(pl.col('uno')&(pl.col('tf')<pl.col('gi')-600)&pl.col('cie').is_not_null()).then(pl.when(pl.col('lado')==0).then(pl.col('cie')-pl.col('pb0')).otherwise(1-pl.col('cie')-pl.col('pb1')))
    d=d.with_columns(clv=cl)
    s=d.group_by('w','um','dep','fam').agg(n=pl.len(),sp=pl.col('pnl').sum(),ss=pl.col('stake').sum(),sp2=(pl.col('pnl')**2).sum(),sps=(pl.col('pnl')*pl.col('stake')).sum(),ss2=(pl.col('stake')**2).sum(),
        tn=pl.col('tn').sum(),mn=pl.col('mn').sum(),nc=pl.col('clv').count(),sc=pl.col('clv').sum(),sc2=(pl.col('clv')**2).sum())
    s.write_parquet(f'{T}/st/st_{m}.parquet',compression='zstd')
    g=d.filter((pl.col('gi')>=INI)&pl.col('uno')&(pl.col('tf')<pl.col('gi')+3600)).select('w','mid',pl.col('lado'),tf=(pl.col('tf')-pl.col('gi')).cast(pl.Int32),usd=pl.col('stake').cast(pl.Float32))
    if g.height: g.sort('mid','tf').write_parquet(f'{T}/st/sen_{m}.parquet',compression='zstd')
    print(m,tot,d.height,s.height,g.height,flush=True)
