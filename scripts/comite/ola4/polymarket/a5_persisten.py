import polars as pl,sys; sys.path.insert(0,'/home/user/ag_datos/ola4/polymarket'); from comun4 import *
D=pl.read_parquet(T+'/elegidos_pos.parquet').with_columns(dia=pl.col('gi')//86400,sem=pl.when(pl.col('gi')<1782864000).then(pl.lit('oct25-jun26')).otherwise(pl.lit('jul-dic26')),pre=pl.col('t')<pl.col('gi'))
def f(d,k):
    a=d.group_by(k+['dia']).agg(p=pl.col('pnl').sum(),s=pl.col('stake').sum(),n=pl.len(),r=(pl.col('pnl')/pl.col('stake')).sum(),c=pl.col('clv').sum(),nc=pl.col('clv').count())
    b=a.group_by(k).agg(pos=pl.col('n').sum(),dias=pl.len(),roi_dinero=100*pl.col('p').sum()/pl.col('s').sum(),roi_plano=100*pl.col('r').sum()/pl.col('n').sum(),clv_pts=100*pl.col('c').sum()/pl.col('nc').sum(),_R=pl.col('r').sum()/pl.col('n').sum())
    c=a.join(b,on=k).group_by(k).agg(se=((pl.col('r')-pl.col('n')*pl.col('_R'))**2).sum().sqrt())
    return b.join(c,on=k).with_columns(z_plano=pl.col('_R')*pl.col('pos')/pl.col('se')).drop('_R','se').sort(k)
pl.Config.set_tbl_rows(300); pl.Config.set_tbl_cols(20); pl.Config.set_tbl_width_chars(200); pl.Config.set_float_precision(2)
print('¿Siguen ganando ELLOS, a su propio precio, después de elegirlos? (sin contar nuestro retraso). P = perdedores')
d=D.filter(pl.col('amb')=='dep'); print(f(d,['crit','sem'])); print(f(d,['crit','pre','sem'])); print(f(d.filter(pl.col('crit').is_in(['G2','GV'])),['crit','dep']))
