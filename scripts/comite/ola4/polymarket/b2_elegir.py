"""B2: elección del día 1 de cada mes con TODAS las posiciones anteriores (mismos 7 criterios y 2 ámbitos de A)."""
import polars as pl,glob,re; T='/tmp/claude-0/s/121186258727/scratchpad/polyola4'
src=open('/home/user/ag_datos/ola4/polymarket/a2_elegidos.py').read(); i=src.index('def crit'); j=src.index('sel=[];net=[]')
S=pl.concat([pl.read_parquet(f) for f in sorted(glob.glob(T+'/b/suma_*.parquet'))]).with_columns(pl.col('n').cast(pl.Int64)); num=[c for c in S.columns if c not in('w','um','dep','fam')]
print('filas',S.height,'posiciones',S['n'].sum(),'monederos',S['w'].n_unique()); S=S.join(S.group_by('w').agg(nt=pl.col('n').sum()).filter(pl.col('nt')>=30).select('w'),on='w',how='semi')
exec(src[i:j]); sel=[]
for ym in range(2025*12+10,2026*12+13):
    H=S.filter(pl.col('um')<ym); H90=H.filter(pl.col('um')>=ym-3)
    A=crit(H,H90,['w','dep']).with_columns(fam=pl.lit('*')); B=crit(H,H90,['w','dep','fam']).select(A.columns); sel.append(pl.concat([A,B]).with_columns(ym=pl.lit(ym,pl.Int32)))
    print(ym//12 if ym%12 else ym//12-1,(ym-1)%12+1,dict(A.group_by('crit').len().sort('crit').iter_rows()),flush=True)
pl.concat(sel).write_parquet(T+'/selb.parquet')
