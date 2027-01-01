"""E1: bloques E (recién abiertos), F (líneas extremas), G (horario y partidos a la vez) y D1 (apuestas seguras dentro del partido)."""
import polars as pl,sys,glob; sys.path.insert(0,'/home/user/ag_datos/ola4/polymarket'); from comun4 import *
M=pl.read_parquet(T+'/M.parquet').filter(pl.col('gi')>=INI)
lq=pl.col('q').str.extract(r'\(([+-]?\d+(?:\.\d+)?)\)').cast(pl.Float64,strict=False)   # el signo de la línea solo es fiable en el texto
M=M.with_columns(ls=pl.when(pl.col('mt')=='spreads').then(lq).otherwise(pl.col('l').cast(pl.Float64)),q0=pl.col('q').str.extract(r'Spread: (.*?) \(')).select('mid','kid','dep','mt','fam','gi','r0','r1','ls','s0','s1','q0','L0','q')
print('hándicaps en los que el equipo del texto no es el lado 0:',M.filter((pl.col('mt')=='spreads')&(pl.col('q0')!=pl.col('s0'))).height,'de',M.filter(pl.col('mt')=='spreads').height)
F=pl.read_parquet(T+'/F5.parquet').filter(pl.col('cp')<0); fa=pl.read_parquet(T+'/fases.parquet')
X=F.join(M,on='mid').join(fa,on='kid').with_columns(dia=pl.col('gi')//86400); BAS=['dep','kid','fase','dia']
def lados(x,cols):
    """una fila por lado comprado"""
    return pl.concat([x.filter(pl.col(f'{a}').is_between(.05,.95)).with_columns(s=pl.lit(s),e=pl.col(a),pago=pl.col(r)) for s,a,r in((0,cols[0],'r0'),(1,cols[1],'r1'))]).with_columns(ret=pl.col('pago')/coste(pl.col('e'))-1)
def tod(d): return pl.concat([d,d.with_columns(dep=pl.lit('TODOS'))])
def nom(x): return x.with_columns(lado=pl.when((pl.col('mt')=='totals')&(pl.col('L0')=='mas')).then(pl.when(pl.col('s')==0).then(pl.lit('Más')).otherwise(pl.lit('Menos'))).when(pl.col('e')>=.5).then(pl.lit('favorito')).otherwise(pl.lit('no favorito')))
# F
t=X.filter(pl.col('mt').is_in(['totals','spreads'])&pl.col('ls').is_not_null()&pl.col('lp').is_between(.01,.99)&((pl.col('mt')=='totals')|(pl.col('q0')==pl.col('s0'))))
k=['kid','cp','mt','s0']; t=t.with_columns(rk=pl.col('ls').rank('dense').over(k)).with_columns(ce=pl.col('rk').sort_by((pl.col('lp')-.5).abs()).first().over(k)).with_columns(ds=pl.col('rk').cast(pl.Int32)-pl.col('ce').cast(pl.Int32))
f=nom(lados(t.filter(pl.col('ds').abs()>=2),('e0','e1'))).with_columns(zona=pl.when(pl.col('ds')>0).then(pl.lit('línea alta')).otherwise(pl.lit('línea baja')))
f=pl.concat([f.with_columns(esc=pl.lit(2)),f.filter(pl.col('ds').abs()>=4).with_columns(esc=pl.lit(4))])
examen(tod(f),['dep','mt','cp','zona','lado','esc'],'F · líneas extremas')
# G
ev=X.filter(pl.col('cp')==-60).unique('kid').select('dep','kid','gi','fase'); import numpy as np
def con(g): v=g['gi'].to_numpy(); o=np.sort(v); return g.with_columns(conc=pl.Series(np.searchsorted(o,v+1800,side='right')-np.searchsorted(o,v-1800,side='left')))
ev=pl.concat([con(g) for _,g in ev.group_by('dep')])
u=ev.filter(pl.col('fase')==0).group_by('dep').agg(u=pl.col('conc').quantile(2/3)); ev=ev.join(u,on='dep').with_columns(muchos=(pl.col('conc')>=pl.col('u'))&(pl.col('conc')>=3))
g=nom(lados(X.filter(pl.col('cp').is_in([-60,-10])).join(ev.select('kid','muchos'),on='kid'),('e0','e1'))).filter(pl.col('fam')!='resto'); dt_=pl.from_epoch('gi',time_unit='s').dt
g=pl.concat([g.filter(pl.col('muchos')).with_columns(cond=pl.lit('muchos a la vez')),g.filter(dt_.hour().is_between(3,9)).with_columns(cond=pl.lit('inicio 03-10 UTC')),g.filter(dt_.weekday().is_in([6,7])&(pl.col('utot')<2000)).with_columns(cond=pl.lit('finde y <2.000 $')),g.filter(dt_.hour().is_between(3,9)&(pl.col('utot')<2000)).with_columns(cond=pl.lit('madrugada y <2.000 $'))],how='diagonal')
examen(tod(g),['dep','fam','cp','cond','lado'],'G · horario y partidos a la vez')
# E
N=pl.concat([pl.read_parquet(x) for x in glob.glob(T+'/op/nue_*.parquet')]).unique('mid').drop('gi').join(M,on='mid').join(fa,on='kid').with_columns(dia=pl.col('gi')//86400,pronto=pl.col('t0')<pl.col('gi')-7200)
print('\nmercados con primera operación ≥ 2 h antes:',N['pronto'].sum(),'· mediana de horas entre el estreno y el inicio',N.filter(pl.col('pronto')).select(((pl.col('gi')-pl.col('t0'))/3600).median()).item())
R=[]
for m in(1,10,60):
    n=N.filter(pl.col('pronto')).with_columns(a=pl.when(pl.col(f'h{m}_0')<pl.col('gi')-7200).then(f'n{m}_0'),b=pl.when(pl.col(f'h{m}_1')<pl.col('gi')-7200).then(f'n{m}_1'))
    y=nom(lados(n,('a','b'))).with_columns(espera=pl.lit(m),sigue=pl.when(pl.col('s')==pl.col('l0').cast(pl.Int32)).then(pl.lit('sigue la 1.ª')).otherwise(pl.lit('contra la 1.ª')))
    for z in(y.with_columns(regla='sigue'),y.with_columns(regla='lado'),y.filter(pl.col('t0')>pl.col('gi')-86400).with_columns(regla=pl.lit('estreno <24 h: ')+pl.col('lado'))): R.append(z.select(*BAS,'fam','espera','regla','ret'))
examen(tod(pl.concat(R)),['dep','fam','espera','regla'],'E · recién abiertos')
# D1
print('\n### D1 · combinaciones seguras dentro del mismo partido, con precios reales siguientes a la foto')
def seg(d,nom):
    d=d.with_columns(c=pl.sum_horizontal([coste(pl.col(x)) for x in('x','y')]+([coste(pl.col('w'))] if 'w' in d.columns else []))).with_columns(gan=pl.col('pg')/pl.col('c')-1); b=d.filter(pl.col('c')<1)
    print(f'  {nom}: {d.height} combinaciones, {b.height} cuestan < 1 ({100*b.height/max(d.height,1):.2f} %), en {b["kid"].n_unique()} partidos; ganancia media de esas {100*(b["gan"].mean() or 0):+.1f} % · pagan menos de 1 (la pareja no era segura): {d.filter(pl.col("pg")<.999).height}')
A=X.select('mid','kid','cp','dep','mt','ls','L0','s0','s1','q0','e0','e1','d_0' if 'd_0' in X.columns else 'age','r0','r1')
ml=A.filter((pl.col('mt')=='moneyline')); h=ml.filter(pl.col('L0')=='eq1_si').select('kid','cp',x='e0',rx='r0'); d=ml.filter(pl.col('L0')=='empate_si').select('kid','cp',y='e0',ry='r0'); v=ml.filter(pl.col('L0')=='eq2_si').select('kid','cp',w='e0',rw='r0')
j=h.unique(['kid','cp']).join(d.unique(['kid','cp']),on=['kid','cp']).join(v.unique(['kid','cp']),on=['kid','cp']).drop_nulls().with_columns(pg=pl.col('rx')+pl.col('ry')+pl.col('rw')); seg(j,'1X2: comprar los tres')
to=A.filter((pl.col('mt')=='totals')&(pl.col('L0')=='mas')); a=to.select('kid','cp','dep',L1='ls',x='e0',rx='r0').drop_nulls(); b=to.select('kid','cp',L2='ls',y='e1',ry='r1').drop_nulls(); j=a.join(b,on=['kid','cp']).filter(pl.col('L1')<pl.col('L2')).with_columns(pg=pl.col('rx')+pl.col('ry')); seg(j,'Más L1 + Menos L2 (L1<L2)'); seg(j.filter(pl.col('L2')-pl.col('L1')<=1.01),'   solo líneas vecinas')
sp=A.filter((pl.col('mt')=='spreads')&(pl.col('q0')==pl.col('s0'))&(pl.col('ls')<0)).select('kid','cp','s0','s1',y='e1',ry='r1').drop_nulls(); m2=ml.filter(pl.col('L0')=='eqA'); g1=pl.concat([m2.select('kid','cp',s0='s0',x='e0',rx='r0'),m2.select('kid','cp',s0='s1',x='e1',rx='r1')]).drop_nulls()
j=g1.join(sp,on=['kid','cp','s0']).with_columns(pg=pl.col('rx')+pl.col('ry')); seg(j,'gana A + B con hándicap a favor')
