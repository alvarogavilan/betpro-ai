"""O1: pasa una vez por las operaciones (se descargan, se usan y se borran) y saca: copia.parquet (precio que quedaba 1, 5 y 15 min después de la primera compra de un elegido),
nuevos.parquet (primera operación de cada mercado y precio a los 1, 10 y 60 min) y futhora.parquet (futuros, por hora)."""
import polars as pl,subprocess,os,sys,json,time; sys.path.insert(0,'/home/user/ag_datos/ola4/polymarket'); from comun4 import T,P,INI
os.makedirs(T+'/op',exist_ok=True)
U='https://github.com/alvarogavilan/betpro-ai/releases/download/poly-operaciones/'
fs=[l.split()[0] for l in open('/home/user/ag_datos/ola4/polymarket/activos.txt') if l.startswith('ops_') and '2025-10'<=l[4:11]<='2027-01']
if not fs:
    r=subprocess.run("for p in 1 2 3; do gh api \"repos/alvarogavilan/betpro-ai/releases/485767992/assets?per_page=100&page=$p\" --jq '.[]|\"\\(.name) \\(.size)\"'; done",shell=True,capture_output=True,text=True).stdout.split('\n')
    fs=[l.split()[0] for l in r if l.startswith('ops_') and '2025-10'<=l[4:11]<='2027-01']
M=pl.read_parquet(T+'/M.parquet',columns=['mid','gi']); fut=pl.read_parquet(P+'/mercados.parquet',columns=['mid','partido']).filter(~pl.col('partido')).select('mid')
E=pl.read_parquet(T+'/elegidos_pos.parquet').filter(pl.col('uno')).group_by('mid','lado','t').agg(pl.len().alias('x')).drop('x')
print(len(fs),'ficheros · señales',E.height,flush=True)
for f in fs:
    k=f[4:-7]; o=f'{T}/op/ok_{k}'
    if os.path.exists(o): continue
    t0=time.time(); g=T+'/o.gz'; subprocess.run(['curl','-sfL','--retry','3','-o',g,U+f],check=True)
    d=pl.read_csv(g,separator='\t',has_header=False,new_columns=['t','mid','o','op','p','s','w','rol'],columns=[0,1,2,3,4,5,7],schema_overrides=dict(t=pl.Int64,mid=pl.Int32,o=pl.Int8,op=pl.String,p=pl.Float32,s=pl.Float32,rol=pl.String),ignore_errors=True)
    d=d.rename({d.columns[-1]:'rol'}) if d.columns[-1]!='rol' else d
    os.remove(g)
    d=d.filter((pl.col('rol')=='T')&pl.col('o').is_in([0,1])&(pl.col('p')>0)&(pl.col('p')<1)).select('t','mid',p=pl.when(pl.col('o')==0).then('p').otherwise(1-pl.col('p')),s='s',d=((pl.col('o')==0)==(pl.col('op')=='B')))
    d=d.with_columns(lado=pl.when('d').then(0).otherwise(1).cast(pl.Int8)).with_columns(pe=pl.when('d').then('p').otherwise(1-pl.col('p'))).with_columns(usd=pl.col('pe')*pl.col('s')).filter(pl.col('usd')>=1).drop('d','s').sort('t')
    x=d.filter(pl.col('usd')>=5).select('mid','lado','t','pe')
    # 1) copiar
    e=E.join(d.select('mid').unique(),on='mid',how='semi')
    for m in(1,5,15):
        r=e.select('mid','lado','t',tt=pl.col('t')+60*m).sort('tt').join_asof(x.rename({'t':'tx','pe':f'e{m}'}).sort('tx'),left_on='tt',right_on='tx',by=['mid','lado'],strategy='forward',tolerance=1800).select('mid','lado','t',f'e{m}',pl.col('tx').alias(f't{m}'))
        e=e.join(r,on=['mid','lado','t'],how='left')
    e.write_parquet(f'{T}/op/cop_{k}.parquet')
    # 2) recién abiertos
    q=d.join(M,on='mid').filter(pl.col('t')<pl.col('gi')); a=q.group_by('mid',maintain_order=True).agg(t0=pl.col('t').first(),p0=pl.col('p').first(),l0=pl.col('lado').first(),gi=pl.col('gi').first())
    y=q.filter(pl.col('usd')>=5).select('mid','lado','t','pe')
    for m in(1,10,60):
        for s in(0,1):
            r=a.select('mid',tt=pl.col('t0')+60*m).sort('tt').join_asof(y.filter(pl.col('lado')==s).select('mid',tx='t',**{f'n{m}_{s}':pl.col('pe')}).sort('tx'),left_on='tt',right_on='tx',by='mid',strategy='forward',tolerance=6*3600)
            a=a.join(r.select('mid',f'n{m}_{s}',pl.col('tx').alias(f'h{m}_{s}')),on='mid',how='left')
    a=a.join(q.group_by('mid').agg(u24=pl.col('usd').filter(pl.col('t')<pl.col('gi')-86400).sum()),on='mid',how='left'); a.write_parquet(f'{T}/op/nue_{k}.parquet')
    # 3) futuros por hora
    z=d.join(fut,on='mid',how='semi').with_columns(h=pl.col('t')//3600)
    if z.height: z.group_by('mid','h').agg(p=pl.col('p').last(),a=pl.col('pe').filter(pl.col('lado')==0).first(),b=pl.col('pe').filter(pl.col('lado')==1).first(),u=pl.col('usd').sum()).write_parquet(f'{T}/op/fut_{k}.parquet')
    open(o,'w').close(); print(f,d.height,e.height,a.height,round(time.time()-t0),flush=True)
print('FIN')
