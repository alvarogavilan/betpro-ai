"""B1: las posiciones publicadas solo cubrían el lote r7 (103.000 partidos). Aquí se rehacen con TODAS las operaciones (los demás lotes nunca se habían usado para monederos).
Misma fórmula que poly_ganadores/posiciones.py. Modo 'suma': sumas por monedero+mes. Modo 'elegidos': posiciones de los elegidos y precio que quedaba 1/5/15 min después."""
import polars as pl,subprocess,os,sys,time,warnings; warnings.filterwarnings('ignore'); sys.path.insert(0,'/home/user/ag_datos/ola4/polymarket'); from comun4 import T
MODO=sys.argv[1]; os.makedirs(T+'/b',exist_ok=True); U='https://github.com/alvarogavilan/betpro-ai/releases/download/poly-operaciones/'
r=subprocess.run("for p in 1 2 3; do gh api \"repos/alvarogavilan/betpro-ai/releases/485767992/assets?per_page=100&page=$p\" --jq '.[]|\"\\(.name) \\(.size)\"'; done",shell=True,capture_output=True,text=True).stdout.split('\n')
fs=sorted([l.split()[0] for l in r if l.startswith('ops_') and ('2024-01' if MODO=='suma' else '2025-10')<=l[4:11]])
M=pl.read_parquet(T+'/M.parquet',columns=['mid','kid','dep','fam','gi','r0','r1','cie','fee'])
if MODO=='elegidos':
    S=pl.read_parquet(T+'/selb.parquet'); SA=S.filter(pl.col('fam')=='*').drop('fam'); SB=S.filter(pl.col('fam')!='*')
for f in fs:
    k=f[4:-7]; o=f'{T}/b/{MODO}_{k}.parquet'
    if os.path.exists(o) or os.path.exists(o+'.nada'): continue
    t0=time.time(); g=f'{T}/b/{MODO}.gz'; subprocess.run(['curl','-sfL','--retry','3','-o',g,U+f],check=True)
    d=pl.read_csv(g,separator='\t',has_header=False,new_columns=['t','mid','o','op','p','s','w','rol'],schema_overrides=dict(t=pl.Int64,mid=pl.Int32,o=pl.Int8,op=pl.String,p=pl.Float32,s=pl.Float32,w=pl.String,rol=pl.String),ignore_errors=True); os.remove(g)
    d=d.join(M.select('mid','fee'),on='mid').filter(pl.col('o').is_in([0,1])&(pl.col('p')>0)&(pl.col('p')<1)).with_columns(w=pl.col('w').str.slice(1).str.to_integer(base=16,dtype=pl.Int64,strict=False),B=pl.col('op')=='B',K=pl.col('rol')=='T',u=pl.col('p').cast(pl.Float64)*pl.col('s')).drop('op','rol')
    if d.height==0: open(o+'.nada','w').close(); continue
    fee=pl.col('u')*pl.col('fee')*pl.col('p')*(1-pl.col('p'))
    def si(x,c): return pl.when(c).then(x).otherwise(0.0).sum()
    B=pl.col('B'); O=pl.col('o')
    a=d.group_by('w','mid').agg(cash=pl.when(B).then(-pl.col('u')).otherwise(pl.col('u')).sum(),fees=si(fee,pl.col('K')),tn=si(pl.col('u'),pl.col('K')),mn=si(pl.col('u'),~pl.col('K')),
        bq0=si(pl.col('s'),B&(O==0)),bq1=si(pl.col('s'),B&(O==1)),bn0=si(pl.col('u'),B&(O==0)),bn1=si(pl.col('u'),B&(O==1)),sq0=si(pl.col('s'),~B&(O==0)),sq1=si(pl.col('s'),~B&(O==1)),sn0=si(pl.col('u'),~B&(O==0)),sn1=si(pl.col('u'),~B&(O==1)),
        t0=pl.col('t').filter(B&(O==0)).min(),t1=pl.col('t').filter(B&(O==1)).min())
    h0=pl.col('bq0')-pl.col('sq0'); h1=pl.col('bq1')-pl.col('sq1')
    a=a.with_columns(h0=h0,h1=h1,stake=pl.col('bn0')+pl.col('bn1')+pl.when((h0<0)&(pl.col('sq0')>0)).then(-h0*(1-pl.col('sn0')/pl.col('sq0'))).otherwise(0)+pl.when((h1<0)&(pl.col('sq1')>0)).then(-h1*(1-pl.col('sn1')/pl.col('sq1'))).otherwise(0)).filter(pl.col('stake')>=5)
    a=a.join(M.drop('fee'),on='mid').with_columns(pnl=pl.col('cash')-pl.col('fees')+pl.col('h0')*pl.col('r0')+pl.col('h1')*pl.col('r1'),uno=pl.col('t0').is_null()!=pl.col('t1').is_null(),lado=pl.when(pl.col('t0').is_not_null()).then(0).otherwise(1).cast(pl.Int8),t=pl.coalesce('t0','t1'),pb=pl.coalesce(pl.when(pl.col('t0').is_not_null()).then(pl.col('bn0')/pl.col('bq0')),pl.col('bn1')/pl.col('bq1')))
    a=a.with_columns(clv=pl.when(pl.col('uno')&(pl.col('t')<pl.col('gi')-600)).then(pl.when(pl.col('lado')==0).then(pl.col('cie')-pl.col('pb')).otherwise(1-pl.col('cie')-pl.col('pb'))))
    if MODO=='suma':
        e=pl.from_epoch(pl.col('gi')+2*86400,time_unit='s').dt
        a.with_columns(um=(e.year().cast(pl.Int32)*12+e.month())).group_by('w','um','dep','fam').agg(n=pl.len(),sp=pl.col('pnl').sum(),ss=pl.col('stake').sum(),sp2=(pl.col('pnl')**2).sum(),sps=(pl.col('pnl')*pl.col('stake')).sum(),ss2=(pl.col('stake')**2).sum(),tn=pl.col('tn').sum(),mn=pl.col('mn').sum(),nc=pl.col('clv').count(),sc=pl.col('clv').sum(),sc2=(pl.col('clv')**2).sum()).write_parquet(o,compression='zstd')
    else:
        e=pl.from_epoch('gi',time_unit='s').dt; a=a.with_columns(ym=(e.year().cast(pl.Int32)*12+e.month()))
        c=['mid','kid','dep','fam','gi','uno','lado','t','pb','stake','pnl','clv','crit','amb']
        q=pl.concat([a.join(SA,on=['w','dep','ym']).with_columns(amb=pl.lit('dep')).select(c),a.join(SB,on=['w','dep','fam','ym']).with_columns(amb=pl.lit('fam')).select(c)])
        x=d.filter(pl.col('K')).join(q.select('mid').unique(),on='mid',how='semi').with_columns(lado=pl.when((pl.col('o')==0)==pl.col('B')).then(0).otherwise(1).cast(pl.Int8)).with_columns(pe=pl.when((pl.col('lado')==pl.col('o'))).then('p').otherwise(1-pl.col('p')))
        x=x.filter(pl.col('pe')*pl.col('s')>=5).select('mid','lado','t','pe').sort('t'); e=q.filter(pl.col('uno')).select('mid','lado','t').unique()
        for m in(1,5,15):
            y=e.select('mid','lado','t',tt=pl.col('t')+60*m).sort('tt').join_asof(x.rename({'t':'tx','pe':f'e{m}'}),left_on='tt',right_on='tx',by=['mid','lado'],strategy='forward',tolerance=1800).select('mid','lado','t',f'e{m}'); q=q.join(y,on=['mid','lado','t'],how='left')
        q.write_parquet(o,compression='zstd')
    print(f,d.height,a.height,round(time.time()-t0),flush=True)
print('FIN')
