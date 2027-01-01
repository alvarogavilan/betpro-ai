"""D2: bloque C. Señales de Polymarket hasta −60 o −10 min, jugadas a la cuota de CIERRE de DraftKings (ESPN)."""
import sys,os,polars as pl; sys.path.insert(0,'/home/user/ag_datos/ola4/polymarket'); from comun4 import *
D=pl.read_parquet(T+'/eeuu.parquet').filter(pl.col('malo')==0).with_columns(dia=pl.col('gi')//86400); D=D.join(fases(D.select('kid','dep','gi')),on='kid')
F=pl.read_parquet(T+'/F5.parquet').filter(pl.col('cp').is_in([-60,-10])); M=pl.read_parquet(T+'/M.parquet',columns=['mid','kid','mt','l','L0','s0','s1','q'])
# ¿la cuota de cierre es previa de verdad? Se compara con Polymarket a −10
x=D.join(F.filter(pl.col('cp')==-10).select('mid','lp','age'),on='mid').with_columns(ph=pl.when(pl.col('s0home')==1).then('lp').otherwise(1-pl.col('lp')),jh=(1/pl.col('ml_home_close'))/(1/pl.col('ml_home_close')+1/pl.col('ml_away_close')))
raro=x.filter((pl.col('ph')-pl.col('jh')).abs()>.15)
print('cierre frente a Polymarket a −10 min (ganador local):'); print(x.group_by('dep').agg(pl.len(),dif_media=(pl.col('ph')-pl.col('jh')).abs().mean(),mas_de_15pts=((pl.col('ph')-pl.col('jh')).abs()>.15).sum()).sort('dep')); 
D=D.join(raro.select('kid'),on='kid',how='anti')   # fuera los cierres que no cuadran (posible cuota en directo): se quitan para las dos direcciones
R=[]
def ap(d,home,merc,regla):
    """home: expresión booleana (apostar al local) o 'O'/'U'"""
    if merc=='ganador': o=pl.when(home).then('ml_home_close').otherwise('ml_away_close'); m=pl.when(home).then(pl.col('hs')>pl.col('as_')).otherwise(pl.col('as_')>pl.col('hs')).cast(pl.Float64)
    elif merc=='hándicap':
        o=pl.when(home).then('so_home_close').otherwise('so_away_close'); z=pl.when(home).then(pl.col('hs')-pl.col('as_')+pl.col('sl_home_close')).otherwise(pl.col('as_')-pl.col('hs')+pl.col('sl_away_close')); m=pl.when(z>0).then(1.).when(z==0).then(.5).otherwise(0.)
    else:
        o=pl.when(home).then('oo_close').otherwise('ou_close'); z=pl.col('hs')+pl.col('as_')-pl.col('to_close'); z=pl.when(home).then(z).otherwise(-z); m=pl.when(z>0).then(1.).when(z==0).then(.5).otherwise(0.)
    e=d.with_columns(o=o,g=m).filter(pl.col('o').is_not_null()&pl.col('g').is_not_null()&(pl.col('o')<=8)).with_columns(ret=pl.when(pl.col('g')==1).then(pl.col('o')-1).when(pl.col('g')==.5).then(0.).otherwise(-1.))
    R.append(e.select('dep','kid','fase','dia','ret',merc=pl.lit(merc),regla=pl.lit(regla)))
fam={'moneyline':'gan','spreads':'han','totals':'tot'}
for cp in(-60,-10):
    f=F.filter(pl.col('cp')==cp); G=D.join(f.select('mid','lp','age','p360','p1440'),on='mid'); sh=pl.col('s0home')==1
    for v,n in(('p360','6 h'),('p1440','24 h')):
        for u in(.02,.03,.05):
            g=G.with_columns(mv=pl.when(sh).then(pl.col('lp')-pl.col(v)).otherwise(pl.col(v)-pl.col('lp'))).filter(pl.col('mv').abs()>=u-1e-6)
            for me in('ganador','hándicap'): ap(g,pl.col('mv')>0,me,f'C1 {cp} sube ≥{u} en {n}')
    g=G.filter(pl.col('age')<3600).with_columns(ph=pl.when(sh).then('lp').otherwise(1-pl.col('lp')))
    g=g.with_columns(vh=pl.col('ph')*pl.col('ml_home_close'),va=(1-pl.col('ph'))*pl.col('ml_away_close')).with_columns(mx=pl.max_horizontal('vh','va'))
    for v in(1.0,1.03): ap(g.filter(pl.col('mx')>=v),pl.col('vh')>=pl.col('va'),'ganador',f'C4 {cp} valor ≥{v}')
    # C3 total implícito
    t=f.filter((pl.col('age')<6*3600)&pl.col('lp').is_between(.1,.9)).join(M.filter((pl.col('mt')=='totals')&(pl.col('L0')=='mas')),on='mid').join(D.select('kid'),on='kid',how='semi').sort('kid','l').group_by('kid',maintain_order=True).agg('l','lp')
    im=[]
    for kid,l,p in t.iter_rows():
        z=sorted(zip(l,p)); r=None
        for (a,pa),(b,pb) in zip(z,z[1:]):
            if pa>=.5>=pb and pa>pb and b-a<=6: r=a+(pa-.5)/(pa-pb)*(b-a)
        if r is None:
            c=min(z,key=lambda q:abs(q[1]-.5))
            if abs(c[1]-.5)<.03: r=c[0]
        if r is not None: im.append((kid,r))
    I=pl.DataFrame(im,schema=['kid','impl'],orient='row'); g=D.join(I.with_columns(pl.col('kid').cast(D['kid'].dtype)),on='kid').with_columns(df=pl.col('impl')-pl.col('to_close'))
    for d1,us in((['nba','ncaab','nfl','ncaaf'],(.5,1,2)),(['nhl','mlb'],(.15,.3,.5))):
        for i,u in enumerate(us): ap(g.filter(pl.col('dep').is_in(d1)&(pl.col('df').abs()>=u)),pl.col('df')>0,'total',f'C3 {cp} total distinto, nivel {i+1}')
    if cp==-10: print('total de Polymarket frente a cierre:',g.group_by('dep').agg(pl.len(),media=pl.col('df').mean(),abs=pl.col('df').abs().mean()).sort('dep').rows())
    # C2 monederos
    fn=T+'/netb.parquet'
    if os.path.exists(fn):
        N=pl.read_parquet(fn).filter((pl.col('cp')==cp)&(pl.col('amb')=='dep')).join(M,on='mid').filter(pl.col('mt').is_in(['moneyline','spreads','totals'])).with_columns(d=pl.col('n0').cast(pl.Int32)-pl.col('n1').cast(pl.Int32))
        N=N.with_columns(d=pl.when(pl.col('crit')=='P').then(-pl.col('d')).otherwise('d'))
        ml=M.filter((pl.col('mt')=='moneyline')&(pl.col('L0')=='eqA')).select('kid',e0='s0').unique('kid'); N=N.join(ml,on='kid',how='left').with_columns(sg=pl.when(pl.col('mt')=='totals').then(pl.when(pl.col('L0')=='mas').then(1).otherwise(0)).when(pl.col('s0')==pl.col('e0')).then(1).when(pl.col('s1')==pl.col('e0')).then(-1).otherwise(0))
        A=N.group_by('kid','crit',es=pl.col('mt')=='totals').agg(net=(pl.col('d')*pl.col('sg')).sum()); W=D.join(A,on='kid')
        for cr in('G1','G2','V1','V2','GV','R90','P'):
            for k in(1,2,4):
                w=W.filter((pl.col('crit')==cr)&(pl.col('net').abs()>=k)); eq=w.filter(~pl.col('es')); to=w.filter(pl.col('es'))
                for me in('ganador','hándicap'): ap(eq,(pl.col('net')>0)==sh,me,f'C2 {cp} {cr} ≥{k}')
                ap(to,pl.col('net')>0,'total',f'C2 {cp} {cr} ≥{k}')
A=pl.concat(R); A=pl.concat([A,A.with_columns(dep=pl.lit('TODOS'))]); ok,pas=examen(A,['dep','merc','regla'],'C · casas de EE. UU. a la cuota de cierre',ver=40); ok.write_csv(SAL+'/salida_d2.csv')
pl.Config.set_tbl_rows(100); pl.Config.set_tbl_cols(20); pl.Config.set_tbl_width_chars(200); pl.Config.set_fmt_str_lengths(50); pl.Config.set_float_precision(3)
print(ok.filter(pl.col('dep')=='TODOS').sort('z',descending=True).head(25))
