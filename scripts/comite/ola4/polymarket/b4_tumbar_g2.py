"""B4: la única regla que roza el listón (G2, ámbito deporte, +30 min, ≥2 elegidos netos). Se intenta tumbar. No cambia el veredicto: z 2,27 < 2,33 = no aprueba."""
import polars as pl,glob,sys; sys.path.insert(0,'/home/user/ag_datos/ola4/polymarket'); from comun4 import *
M=pl.read_parquet(T+'/M.parquet',columns=['mid','kid','dep','fam','mt','gi','r0','r1']); fa=pl.read_parquet(T+'/fases.parquet')
N=pl.read_parquet(T+'/netb.parquet').filter((pl.col('crit')=='G2')&(pl.col('amb')=='dep')&(pl.col('cp')==30)).with_columns(d=pl.col('n0').cast(pl.Int32)-pl.col('n1').cast(pl.Int32)).filter(pl.col('d').abs()>=2)
F=pl.concat([pl.scan_parquet(f).filter(pl.col('cp')==30).select('mid','lp','age','pgi','e0','e1','v0','v1','l0','l1','u0','u1').collect().join(N.select('mid'),on='mid',how='semi') for f in sorted(glob.glob(P+'/foto_202[56]-*.parquet'))]).unique('mid')
J=N.join(F,on='mid').join(M,on='mid').join(fa,on='kid'); s=pl.col('d')>0
J=J.with_columns(dia=pl.col('gi')//86400,e=pl.when(s).then('e0').otherwise('e1'),v=pl.when(s).then('v0').otherwise('v1'),l=pl.when(s).then('l0').otherwise('l1'),pago=pl.when(s).then('r0').otherwise('r1'),x=pl.lit('x')).filter(pl.col('e').is_between(.05,.95)).with_columns(ret=pl.col('pago')/coste(pl.col('e'))-1)
def w(d,n,k='dia'):
    r=resumen(d.with_columns(dia=pl.col(k)),['x']).sort('fase'); print(f'  {n:46s}',' | '.join(f"{['ENT','ELE','CIE'][q['fase']]} n{q['N']} {100*q['R']:+.1f}% z{q['z']:.1f}" for q in r.iter_rows(named=True)))
w(J,'regla, z por día'); w(J,'regla, z por partido','kid'); w(J.unique('kid',keep='first',maintain_order=True),'una sola apuesta por partido')
w(J.filter(pl.col('pago')!=.5),'sin partidos anulados'); w(J.filter(pl.col('v').is_not_null()).with_columns(ret=pl.col('pago')/coste(pl.col('v'))-1),'precio medio de 100 $'); w(J.filter(pl.col('l').is_not_null()).with_columns(ret=pl.col('pago')/coste(pl.col('l'))-1),'dos minutos más tarde')
w(J.with_columns(ret=pl.col('pago')/coste(pl.col('e'),.02)-1),'un céntimo peor'); w(J.filter(pl.col('e')<.85),'precio < 0,85')
m=J.filter(pl.col('fase')==2).group_by('dia').agg(pl.col('ret').sum()).sort('ret',descending=True)['dia'].head(5); w(J.filter(~((pl.col('fase')==2)&pl.col('dia').is_in(m.to_list()))),'sin los 5 mejores días del CIEGO')
for d in J.group_by('dep').len().sort('len',descending=True)['dep'].head(6): w(J.filter(pl.col('dep')==d),d)
q=J.with_columns(mes=pl.from_epoch('gi',time_unit='s').dt.strftime('%Y-%m')).group_by('mes').agg(n=pl.len(),roi=(100*pl.col('ret').mean()).round(1)).sort('mes'); print('  por mes:',q.rows())
# control: mismo mercado y minuto, mismo tramo de precio, sin mirar monederos (comprar el mismo lado a la misma hora en mercados sin elegidos)
A=pl.read_parquet(T+'/F5.parquet').filter(pl.col('cp')==30).join(M,on='mid').join(fa,on='kid').join(J.select('mid'),on='mid',how='anti'); A=pl.concat([A.select('dep','fam','fase',e='e0',p='r0'),A.select('dep','fam','fase',e='e1',p='r1')]).filter(pl.col('e').is_between(.05,.95)).with_columns(ret=pl.col('p')/coste(pl.col('e'))-1,b=(pl.col('e')*10).floor())
c=A.group_by('dep','fam','fase','b').agg(base=pl.col('ret').mean(),nb=pl.len()); J=J.with_columns(b=(pl.col('e')*10).floor()).join(c,on=['dep','fam','fase','b'],how='left'); print('  ROI de comprar lo mismo sin mirar monederos (mismo deporte, mercado y precio):',[(f,round(100*b,1)) for f,b in J.group_by('fase').agg(pl.col('base').mean()).sort('fase').rows()])
