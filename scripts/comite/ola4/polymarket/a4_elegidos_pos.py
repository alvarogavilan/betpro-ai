"""A4: posiciones POSTERIORES a la elección de los monederos elegidos (para ver si siguen ganando ellos) y hora exacta de su primera compra, también en directo."""
import polars as pl,subprocess,os,sys; sys.path.insert(0,'/home/user/ag_datos/ola4/polymarket'); from comun4 import T
U='https://github.com/alvarogavilan/betpro-ai/releases/download/poly-operaciones/'
M=pl.read_parquet(T+'/M.parquet',columns=['mid','kid','dep','fam','gi','r0','r1','cie']); S=pl.read_parquet(T+'/sel.parquet')
cols=['w','mid','cash','fees','stake','h0','h1','n','tn','mn','tfb0','pb0','bq0','tfb1','pb1','bq1','t0']; out=[]
for ym in range(2025*12+10,2026*12+13):
    m=f'{(ym-1)//12}-{(ym-1)%12+1:02d}'; f=T+'/pos2.gz'; subprocess.run(['curl','-sfL','-o',f,U+f'pos_{m}.tsv.gz'],check=True)
    d=pl.read_csv(f,separator='\t',has_header=False,new_columns=cols,schema_overrides={c:pl.Float64 for c in cols if c not in('w','mid','tfb0','tfb1','t0','n')}|dict(w=pl.String,mid=pl.Int32,tfb0=pl.Int64,tfb1=pl.Int64,t0=pl.Int64)); os.remove(f)
    d=d.filter(pl.col('stake')>=5).with_columns(w=pl.col('w').str.slice(1).str.to_integer(base=16,dtype=pl.Int64)).join(M,on='mid')
    s=S.filter(pl.col('ym')==ym).drop('ym'); A=s.filter(pl.col('fam')=='*').drop('fam'); B=s.filter(pl.col('fam')!='*')
    d=d.with_columns(pnl=pl.col('cash')-pl.col('fees')+pl.col('h0')*pl.col('r0')+pl.col('h1')*pl.col('r1'),uno=pl.col('tfb0').is_null()!=pl.col('tfb1').is_null(),lado=pl.when(pl.col('tfb0').is_not_null()).then(0).otherwise(1).cast(pl.Int8),t=pl.coalesce('tfb0','tfb1'),pb=pl.coalesce(pl.when(pl.col('tfb0').is_not_null()).then('pb0'),'pb1'))
    d=d.with_columns(clv=pl.when(pl.col('uno')&(pl.col('t')<pl.col('gi')-600)).then(pl.when(pl.col('lado')==0).then(pl.col('cie')-pl.col('pb')).otherwise(1-pl.col('cie')-pl.col('pb'))))
    c=['mid','kid','dep','fam','gi','uno','lado','t','pb','stake','pnl','clv','crit','amb']
    out.append(pl.concat([d.join(A,on=['w','dep']).with_columns(amb=pl.lit('dep')).select(c),d.join(B,on=['w','dep','fam']).with_columns(amb=pl.lit('fam')).select(c)])); print(m,out[-1].height,flush=True)
pl.concat(out).write_parquet(T+'/elegidos_pos.parquet')
