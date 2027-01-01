"""F2: intento de tumbar D4 (futuro que sube ≥40 % en ≤6 h → comprar NO y esperar). Fallo sospechado: el catálogo solo guarda mercados YA resueltos; en un torneo sin acabar solo están los eliminados."""
import polars as pl,sys; sys.path.insert(0,'/home/user/ag_datos/ola4/polymarket'); from comun4 import *
D=pl.read_parquet(T+'/fut_d4.parquet').filter((pl.col('salida')=='final')&(pl.col('lado')=='compra No')&pl.col('regla').is_in(['sube ×1.4','sube ×1.2']))
M=pl.read_parquet(P+'/mercados.parquet').filter(~pl.col('partido')).select('mid','ev','t','q','r0','neg','fin','v'); E=M.group_by('ev').agg(nm=pl.len(),g=pl.col('r0').sum(),neg=pl.col('neg').any(),t=pl.col('t').first()); D=D.join(E,on='ev')
def w(x,n):
    for cl in('ev','sem'):
        r=resumen(x.with_columns(dia=pl.col(cl)),['regla']).sort('regla','fase'); 
        if cl=='ev': a=r
        else: b=r
    for g in('sube ×1.4',): print(f'  {n:58s}',' | '.join(f"{['ENT','ELE','CIE'][q['fase']]} n{q['N']} {100*q['R']:+.1f}% z_ev{q['z']:.1f} z_sem{h['z']:.1f}" for q,h in zip(a.filter(pl.col('regla')==g).iter_rows(named=True),b.filter(pl.col('regla')==g).iter_rows(named=True))))
w(D,'todo'); w(D.filter(pl.col('neg')&(pl.col('g')==1)),'grupo excluyente CON ganador ya resuelto'); w(D.filter(pl.col('neg')&(pl.col('g')==0)),'grupo excluyente SIN ganador (torneo sin acabar)')
w(D.filter(pl.col('nm')==1),'pregunta suelta'); w(D.filter(~pl.col('neg')&(pl.col('nm')>1)),'varias preguntas no excluyentes')
L=D.filter(pl.col('neg')&(pl.col('g')==1)); w(L.filter(pl.col('c')<.5),'  con ganador, NO a < 0,50'); w(L.filter(pl.col('c').is_between(.5,.8)),'  con ganador, NO a 0,50-0,80'); w(L.filter(pl.col('c')>.8),'  con ganador, NO a > 0,80')
print('\nPlacebo: el mismo «NO» en los mismos torneos acabados cuando el futuro BAJA ≥40 % en ≤6 h')
D=pl.read_parquet(T+'/fut_d4.parquet').filter((pl.col('salida')=='final')&(pl.col('lado')=='compra No')&(pl.col('regla')=='baja ×1.4')).with_columns(regla=pl.lit('sube ×1.4')).join(E,on='ev'); w(D.filter(pl.col('neg')&(pl.col('g')==1)),'baja ×1,4, con ganador')
print('\nRegla limpia (torneo acabado, sube ≥40 %), por deporte y por tamaño del grupo, todas las fases juntas (descriptivo)')
L=L.filter(pl.col('regla')=='sube ×1.4').with_columns(fase=pl.lit(0),dia=pl.col('ev')); print(resumen(L,['dep']).filter(pl.col('N')>=40).sort('N',descending=True).rows())
m=L.group_by('ev').agg(s=pl.col('ret').sum(),n=pl.len()).sort('s',descending=True); tot=L['ret'].sum(); print('ganancia total',round(tot,1),'u en',L.height,'apuestas; sin los 5 mejores torneos',round(tot-m['s'].head(5).sum(),1),'u')
