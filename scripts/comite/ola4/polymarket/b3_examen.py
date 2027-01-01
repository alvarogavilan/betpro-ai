"""B3: bloque A definitivo con todas las operaciones. (1) ¿siguen ganando ellos? (2) señal en las fotos (3) copia a los 1, 5 y 15 min (4) tablas para fútbol y EE. UU."""
import polars as pl,sys,glob; sys.path.insert(0,'/home/user/ag_datos/ola4/polymarket'); from comun4 import *
fs=glob.glob(T+'/b/elegidos_*.parquet'); D=pl.concat([pl.read_parquet(f).with_columns(r7=pl.lit('_r7_' in f)) for f in fs]); print('posiciones de elegidos',D.height)
M=pl.read_parquet(T+'/M.parquet',columns=['mid','r0','r1']); fa=pl.read_parquet(T+'/fases.parquet'); pl.Config.set_tbl_rows(300); pl.Config.set_tbl_cols(25); pl.Config.set_tbl_width_chars(220); pl.Config.set_float_precision(2)
D=D.with_columns(dia=pl.col('gi')//86400,cuando=pl.when(pl.col('t')<pl.col('gi')).then(pl.lit('previo')).otherwise(pl.lit('directo')),sem=pl.when(pl.col('gi')<1782864000).then(pl.lit('oct-jun')).otherwise(pl.lit('jul-dic')))
def f(d,k):
    a=d.group_by(k+['dia']).agg(p=pl.col('pnl').sum(),s=pl.col('stake').sum(),n=pl.len(),r=(pl.col('pnl')/pl.col('stake')).sum(),c=pl.col('clv').sum(),nc=pl.col('clv').count()); b=a.group_by(k).agg(pos=pl.col('n').sum(),roi_dinero=100*pl.col('p').sum()/pl.col('s').sum(),roi_plano=100*pl.col('r').sum()/pl.col('n').sum(),clv_pts=100*pl.col('c').sum()/pl.col('nc').sum(),_R=pl.col('r').sum()/pl.col('n').sum())
    c=a.join(b,on=k).group_by(k).agg(se=((pl.col('r')-pl.col('n')*pl.col('_R'))**2).sum().sqrt()); return b.join(c,on=k).with_columns(z=pl.col('_R')*pl.col('pos')/pl.col('se')).drop('_R','se').sort(k)
print('\n(1) Resultado PROPIO de los elegidos después de elegirlos'); print(f(D.filter(pl.col('amb')=='dep'),['crit','cuando','sem']))
# (2) fotos
S=D.filter(pl.col('uno')).with_columns(tf=pl.col('t')-pl.col('gi')).select('mid','lado','tf','crit','amb','r7')
N=pl.concat([S.filter(pl.col('tf')<=c*60).group_by('mid','crit','amb','r7').agg(n0=(pl.col('lado')==0).sum(),n1=(pl.col('lado')==1).sum()).with_columns(cp=pl.lit(c,pl.Int16)) for c in(-360,-60,-10,30,60)]); N.write_parquet(T+'/netb.parquet')
MM=pl.read_parquet(T+'/M.parquet',columns=['mid','kid','dep','fam','gi','r0','r1']); F=pl.read_parquet(T+'/F5.parquet')
N=N.with_columns(d=pl.col('n0').cast(pl.Int32)-pl.col('n1').cast(pl.Int32)).filter(pl.col('d')!=0).with_columns(d=pl.when(pl.col('crit')=='P').then(-pl.col('d')).otherwise('d'))
J=N.join(F.select('mid','cp','lp','e0','e1'),on=['mid','cp']).join(MM,on='mid').join(fa,on='kid').join(F.filter(pl.col('cp')==-10).select('mid',lp10='lp'),on='mid',how='left'); s=pl.col('d')>0
J=J.with_columns(e=pl.when(s).then('e0').otherwise('e1'),pago=pl.when(s).then('r0').otherwise('r1'),q10=pl.when(s).then('lp10').otherwise(1-pl.col('lp10')),dia=pl.col('gi')//86400).filter(pl.col('e').is_between(.05,.95)).with_columns(ret=pl.col('pago')/coste(pl.col('e'))-1,ret0=pl.col('pago')/pl.col('e')-1,der=pl.col('q10')-pl.col('e'))
L=pl.concat([J.filter(pl.col('d').abs()>=k).with_columns(k=pl.lit(k)) for k in(1,2,4)]); A=pl.concat([L,L.with_columns(dep=pl.lit('TODOS'))]); K=['dep','crit','amb','cp','k']
ok,pas=examen(A,K,'A · elegidos con su pasado (todas las operaciones), entrada en la foto',ver=40); ok.write_csv(SAL+'/salida_b3_fotos.csv')
print(L.filter((pl.col('fase')<2)&(pl.col('amb')=='dep')).group_by('crit','cp','k').agg(n=pl.len(),con_costes=100*pl.col('ret').mean(),sin_costes=100*pl.col('ret0').mean(),precio=pl.col('e').mean(),sigue_hasta_el_inicio=100*pl.col('der').mean()).sort('crit','cp','k').filter(pl.col('n')>=100))
# (3) copia con retraso
C=D.filter(pl.col('uno')).join(M,on='mid').join(fa,on='kid',how='inner'); R=[]
C=C.sort('t').with_columns(ord=pl.int_range(pl.len()).over('mid','lado','crit','amb'))
for k in(1,2,4):
    c=C.filter(pl.col('ord')==k-1)   # se entra cuando llega el elegido nº k a ese lado, una vez por mercado y lado
    for m in(1,5,15):
        x=c.with_columns(lado2=pl.when(pl.col('crit')=='P').then(1-pl.col('lado')).otherwise('lado')).with_columns(e=pl.when(pl.col('crit')=='P').then(None).otherwise(pl.col(f'e{m}'))).filter(pl.col('e').is_between(.05,.95))
        R.append(x.with_columns(pago=pl.when(pl.col('lado')==0).then('r0').otherwise('r1'),k=pl.lit(k),ret_min=pl.lit(m)).with_columns(ret=pl.col('pago')/coste(pl.col('e'))-1,ret0=pl.col('pago')/pl.col('e')-1,peor=pl.col('e')-pl.col('pb')).select('dep','kid','fam','fase','dia','crit','amb','cuando','k','ret_min','ret','ret0','peor','r7'))
Z=pl.concat(R); Z.write_parquet(T+'/copia.parquet'); ZZ=pl.concat([Z,Z.with_columns(dep=pl.lit('TODOS'))])
ok,pas=examen(ZZ,['dep','crit','amb','cuando','k','ret_min'],'A · copiar con retraso a los elegidos',ver=60); ok.write_csv(SAL+'/salida_b3_copia.csv'); pas.write_csv(SAL+'/salida_b3_copia_pasan.csv')
print(Z.filter((pl.col('fase')<2)&(pl.col('amb')=='dep')).group_by('cuando','crit','k','ret_min').agg(n=pl.len(),con_costes=100*pl.col('ret').mean(),sin_costes=100*pl.col('ret0').mean(),peor_que_ellos_pts=100*pl.col('peor').mean()).sort('cuando','crit','k','ret_min').filter(pl.col('n')>=100))
# (4) fútbol: netos en el corte temprano y a −60 min
B=pl.read_parquet(T+'/futbol.parquet').filter(pl.col('mid').is_not_null()).select('kid','sel','mid','inv','gi','ct'); Q=D.filter(pl.col('uno')&(pl.col('amb')=='dep')).select('mid','lado','t','crit').join(B,on='mid'); o=[]
for mom,co in(('temprana',pl.col('ct')),('cierre',pl.col('gi')-3600)):
    q=Q.filter(pl.col('t')<=co).with_columns(v=pl.when(pl.col('lado')==pl.col('inv').cast(pl.Int8)).then(1).otherwise(-1)).group_by('kid','sel','crit').agg(net=pl.col('v').sum()).with_columns(net=pl.when(pl.col('crit')=='P').then(-pl.col('net')).otherwise('net'),mom=pl.lit(mom)); o.append(q)
pl.concat(o).write_parquet(T+'/futbol_mon.parquet')
