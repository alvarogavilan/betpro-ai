import polars as pl,glob,sys; sys.path.insert(0,'/home/user/ag_datos/ola4/polymarket'); from comun4 import *
M=pl.read_parquet(T+'/M.parquet',columns=['mid','kid','dep','fam','gi','r0','r1']).filter(pl.col('gi')>=INI)
import os
fe=T+'/F5.parquet'
if not os.path.exists(fe):
    F=pl.concat([pl.scan_parquet(f).filter(pl.col('cp').is_in([-360,-60,-10,30,60])).select('mid','cp','lp','age','e0','e1','p360','p1440','utot','ntot').collect() for f in sorted(glob.glob(P+'/foto_202[56]-*.parquet'))]).unique(['mid','cp']).join(M.select('mid'),on='mid',how='semi'); F.write_parquet(fe)
F=pl.read_parquet(fe)
fa=fases(F.filter(pl.col('cp')==-10).join(M,on='mid').select('kid','dep','gi')); fa.write_parquet(T+'/fases.parquet')
N=pl.read_parquet(T+'/net.parquet').with_columns(d=pl.col('n0').cast(pl.Int32)-pl.col('n1').cast(pl.Int32)).filter(pl.col('d')!=0)
# los perdedores se siguen al revés
N=N.with_columns(d=pl.when(pl.col('crit')=='P').then(-pl.col('d')).otherwise(pl.col('d')))
J=N.join(F.select('mid','cp','lp','e0','e1'),on=['mid','cp']).join(M,on='mid').join(fa,on='kid').join(F.filter(pl.col('cp')==-10).select('mid',lp10='lp'),on='mid',how='left')
s=pl.col('d')>0
J=J.with_columns(e=pl.when(s).then('e0').otherwise('e1'),pago=pl.when(s).then('r0').otherwise('r1'),p=pl.when(s).then('lp').otherwise(1-pl.col('lp')),q10=pl.when(s).then('lp10').otherwise(1-pl.col('lp10')),
  dia=(pl.col('gi')//86400)).filter(pl.col('e').is_between(.05,.95))
J=J.with_columns(ret=pl.col('pago')/coste(pl.col('e'))-1,ret0=pl.col('pago')/coste(pl.col('e'),0,0)-1,der=pl.col('q10')-pl.col('e'))
L=pl.concat([J.filter(pl.col('d').abs()>=k).with_columns(k=pl.lit(k)) for k in(1,2,4)])
A=pl.concat([L,L.with_columns(dep=pl.lit('TODOS'))]); K=['dep','crit','amb','cp','k']
ok,pas=examen(A,K,'A · monederos elegidos con su pasado, seguidos en Polymarket',ver=40)
ok.write_csv(SAL+'/salida_a3.csv')
print('\nTodos los deportes juntos (ENTRENO+ELEGIR): ROI con costes, sin costes ni deslizamiento, y cuánto sigue moviéndose el precio hasta −10 min')
x=L.filter(pl.col('fase')<2).group_by('crit','amb','cp','k').agg(n=pl.len(),roi=100*pl.col('ret').mean(),bruto=100*pl.col('ret0').mean(),acierta=pl.col('pago').mean(),precio=pl.col('e').mean(),sigue=100*pl.col('der').mean()).sort('crit','amb','cp','k')
pl.Config.set_tbl_rows(300); pl.Config.set_tbl_width_chars(200); pl.Config.set_float_precision(2)
print(x.filter(pl.col('amb')=='dep'))
