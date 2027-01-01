"""C2: bloque B (fútbol con Bet365/Betfair). Con o sin monederos (si ya existe futbol_mon.parquet)."""
import sys,os,numpy as np,polars as pl; sys.path.insert(0,'/home/user/ag_datos/ola4/polymarket'); from comun4 import *
D=pl.read_parquet(T+'/futbol.parquet').with_columns(dia=pl.col('ts')//86400,dep=pl.lit('futbol'))
D=D.join(fases(D.select('kid','dep','gi')),on='kid'); g3=pl.col('sel').is_in(['H','D','A']); D=D.with_columns(mer=pl.when(g3).then(pl.lit('1X2')).otherwise(pl.lit('2,5')))
for c in('Avg','AvgC','B365','B365C','BFE','BFEC'): D=D.with_columns(((1/pl.col(c))/(1/pl.col(c)).sum().over('kid','mer')).alias('j_'+c))
print('partidos por fase',D.unique('kid').group_by('fase').agg(pl.len(),pl.col('ts').min()).sort('fase').rows())
def reg(d,y,xs):
    d=d.drop_nulls([y]+xs); X=d.select(xs).to_numpy(); X=X-X.mean(0); Y=d[y].to_numpy(); Y=Y-Y.mean(); B=np.linalg.inv(X.T@X); b=B@X.T@Y; e=(Y-X@b)[:,None]*X; _,i=np.unique(d['dia'].to_numpy(),return_inverse=True); S=np.zeros((i.max()+1,len(xs))); np.add.at(S,i,e); V=B@(S.T@S)@B; return len(d),b,b/np.sqrt(np.diag(V))
E=D.with_columns(dif=pl.col('p')-pl.col('j_Avg'),m24=pl.col('p')-pl.col('p24'),d=pl.col('j_AvgC')-pl.col('j_Avg'),d3=pl.col('j_B365C')-pl.col('j_B365'),y=pl.col('gana')-pl.col('j_AvgC'))
print('¿Se mueve luego la línea? (solo ENTRENO+ELEGIR). Cambio de la cuota justa, temprana→cierre = a·(Polymarket−casa) + b·(subida de Polymarket en 24 h)')
for mer in('1X2','2,5'):
    e=E.filter((pl.col('mer')==mer)&(pl.col('fase')<2)&(pl.col('sel')!='U'))
    for n,y in(('media','d'),('Bet365','d3')):
        N,b,t=reg(e,y,['dif','m24']); print(f'  {mer} {n}: n {N} · a {b[0]:+.3f} (t {t[0]:+.1f}) · b {b[1]:+.3f} (t {t[1]:+.1f})')
    for u in(.02,.03,.05):
        x=e.filter(pl.col('m24')>=u); print(f'  {mer}: Polymarket subió ≥{u:.2f} en 24 h: {x.height} casos; después la casa mueve {100*(x["d"].mean() or 0):+.2f} puntos a favor; en el {100*((x["d"]>0).mean() or 0):.0f} % de los casos baja la cuota')
R=[]
def ad(nom,c,odd,tipo):
    for casa,o in odd:
        x=D.filter(c&pl.col(o).is_not_null()&(pl.col(o)<=8)); q=pl.col(o) if not o.startswith('BFE') else 1+(pl.col(o)-1)*.95
        x=x.with_columns(ret=pl.when(pl.col('gana')==1).then(q-1).otherwise(-1.0))
        for m in('1X2','2,5','los dos'):
            R.append((x if m=='los dos' else x.filter(pl.col('mer')==m)).select('kid','fase','dia','ret',regla=pl.lit(nom),momento=pl.lit(tipo),casa=pl.lit(casa),merc=pl.lit(m)))
for tipo,p,p24,pa,p6,odd in(('temprana','p','p24','pa',None,(('Bet365','B365'),('Betfair','BFE'))),('cierre','q','q24','qa','q6',(('Bet365','B365C'),('Betfair','BFEC')))):
    b=pl.col(odd[0][1])
    for u in(.02,.03,.05): ad(f'B1 sube ≥{u} en 24 h',pl.col(p)-pl.col(p24)>=u-1e-6,odd,tipo)
    for u in(.03,.05): ad(f'B2 sube ≥{u} desde que abrió',pl.col(p)-pl.col(pa)>=u-1e-6,odd,tipo)
    for v in(1.0,1.03): ad(f'B3 sube ≥0.02 y valor ≥{v}',(pl.col(p)-pl.col(p24)>=.02-1e-6)&(pl.col(p)*b>=v),odd,tipo)
    f=T+'/futbol_mon.parquet'
    if os.path.exists(f):
        W=pl.read_parquet(f).filter(pl.col('mom')==tipo); D0=D
        for cr in('G1','G2','V1','V2','GV','R90','P'):
            D=D0.join(W.filter(pl.col('crit')==cr).select('kid','sel','net'),on=['kid','sel'])
            for k in(1,2,4): ad(f'B4 {cr} netos ≥{k}',pl.col('net')>=k,odd,tipo)
            ad(f'B5 {cr} netos ≥1 y valor ≥1',(pl.col('net')>=1)&(pl.col(p)*b>=1),odd,tipo)
        D=D0
A=pl.concat(R); K=['momento','casa','merc','regla']; ok,pas=examen(A,K,'B · fútbol, avisos de Polymarket jugados en Bet365 y Betfair',ver=40); ok.write_csv(SAL+'/salida_c2.csv')
pl.Config.set_tbl_rows(200); pl.Config.set_tbl_cols(20); pl.Config.set_tbl_width_chars(200); pl.Config.set_fmt_str_lengths(50); pl.Config.set_float_precision(3)
print(ok.filter((pl.col('casa')=='Bet365')&(pl.col('merc')=='los dos')).select(*K,'N','R','z','N_L','R_L','z_L').sort('momento','regla'))
