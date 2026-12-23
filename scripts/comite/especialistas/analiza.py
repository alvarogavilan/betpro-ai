"""Especialistas previos al partido. Ver PROTOCOLO.md. Uso: analiza.py <dir previas> <dir mercados.parquet> <largas.parquet> <dir salida>"""
import sys,os,glob,time,math,json,numpy as np,polars as pl
from datetime import datetime,timezone
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','poly_patrones')); import base; from base import est
D,DM,LG,O=sys.argv[1:5]; T0=time.time(); log=lambda *a:print(f'[{time.time()-T0:4.0f}s]',*a,flush=True)
MK=base.mercados(DM).select('mid','kid','dep','r0','r1','gi').with_columns(pl.col('dep').cast(pl.Categorical))
FN=O+'/notas.parquet'
if not os.path.exists(FN):
    fs=sorted(glob.glob(D+'/*.parquet')); por={}
    for f in fs: por.setdefault(os.path.basename(f)[4:11],[]).append(f)
    P=[]; C=[]
    for k,v in por.items():
        d=pl.concat([pl.read_parquet(f) for f in v]).unique()
        C.append(d.sort('t').group_by('mid').agg(t=pl.col('t').last(),pc=pl.when(pl.col('s')==0).then(pl.col('e')).otherwise(1-pl.col('e')).last()))
        P.append(d.group_by('w','mid','s').agg(usd=(pl.col('e')*pl.col('sh')).sum(),sh=pl.col('sh').sum(),t0=pl.col('t').min()))
    C=pl.concat(C).sort('t').group_by('mid').last().select('mid','pc')
    N=pl.concat(P).group_by('w','mid','s').agg(pl.col('usd','sh').sum(),pl.col('t0').min()).join(MK,on='mid').join(C,on='mid')
    z=pl.col('s')==0
    N=N.select('w','mid','s','dep','gi','t0','usd',e=(pl.col('usd')/pl.col('sh')).cast(pl.Float32),res=pl.when(z).then('r0').otherwise('r1'),pc=pl.when(z).then(pl.col('pc')).otherwise(1-pl.col('pc')).cast(pl.Float32)).drop_nulls().with_columns(a=pl.col('res')-pl.col('e'),b=pl.col('pc')-pl.col('e'))
    N.write_parquet(FN)
N=pl.read_parquet(FN); log('notas',len(N),'carteras',N['w'].n_unique(),'mercados',N['mid'].n_unique(),'M$',round(N['usd'].sum()/1e6))
mes=lambda c:(c.dt.year()*12+c.dt.month()).cast(pl.Int32)
N=N.with_columns(u=mes(pl.from_epoch(pl.col('gi')+7*86400))+1)     # primer mes en que esta nota ya se puede usar
H=lambda q:q.agg(n=pl.len(),A=pl.col('a').sum(),A2=(pl.col('a')**2).sum(),B=pl.col('b').sum(),B2=(pl.col('b')**2).sum())
G=pl.concat([H(N.group_by('w','dep','u')).with_columns(pl.col('dep').cast(pl.String)),H(N.group_by('w','u')).with_columns(dep=pl.lit('*')).select('w','dep','u','n','A','A2','B','B2')]); log('sumas',len(G))
Z=lambda S,S2:(S/pl.col('n'))/(((S2/pl.col('n')-(S/pl.col('n'))**2).clip(1e-6))/pl.col('n')).sqrt()
ESP=[]
for m in range(2026*12+1,2026*12+13):
    x=G.filter(pl.col('u')<=m).group_by('w','dep').agg(pl.col('n','A','A2','B','B2').sum()).filter(pl.col('n')>=30).with_columns(za=Z(pl.col('A'),pl.col('A2')),zb=Z(pl.col('B'),pl.col('B2')))
    x=x.with_columns(TA=pl.col('za')>=2,TB=pl.col('zb')>=3,TC=(pl.col('za')>=1.5)&(pl.col('zb')>=1.5),TP=pl.col('za')<=-2).filter(pl.any_horizontal('TA','TB','TC','TP')); ESP.append(x.with_columns(m=pl.lit(m,pl.Int32)))
ESP=pl.concat(ESP); print(ESP.group_by('m').agg(pl.col('TA','TB','TC','TP').sum()).sort('m')); ESP.write_parquet(O+'/esp.parquet')
# persistencia: elegidos hasta el mes m -> qué hacen con los partidos de ese mes
N=N.with_columns(m=mes(pl.from_epoch('gi'))); X=N.filter(pl.col('m')>2026*12).with_columns(dep=pl.col('dep').cast(pl.String))
print('PERSISTENCIA (ganancia por acción en los partidos del mes siguiente, en puntos; antes de costes)')
r=lambda q:(len(q),round(100*q['a'].mean(),2),round(100*q['b'].mean(),2),round(100*(q['res'].sum()/q['e'].sum()-1),2))
print('  todas las carteras',r(X))
for t in('TA','TB','TC','TP'):
    for amb,on in(('su deporte',['w','m','dep']),('cualquiera',['w','m'])):
        q=X.join((ESP.filter(pl.col(t)&(pl.col('dep')!='*')) if len(on)==3 else ESP.filter(pl.col(t)&(pl.col('dep')=='*'))).select(on),on=on,how='semi'); print(f'  {t} {amb}: notas, resultado, cierre, ROI % =',r(q))
log('persistencia')
# señales
SK=pl.concat([ESP.select('w').unique()]); fs=glob.glob(D+'/*.parquet')
OPS=pl.concat([pl.scan_parquet(f).join(SK.lazy(),on='w',how='semi').collect() for f in fs if os.path.basename(f)[4:11]>='2025-12']).unique().join(MK.select('mid','dep','gi').with_columns(pl.col('dep').cast(pl.String)),on='mid').with_columns(m=mes(pl.from_epoch('gi'))).filter(pl.col('m')>2026*12); log('compras de elegidas',len(OPS))
B=pl.read_parquet(LG,columns=['mid','kid','dep','mt','lado','cp','gi','s','e','lp','vw','tarde','c','pago','ret']).filter(pl.col('cp').is_in([-360,-60,-10])&pl.col('ret').is_not_null()&(pl.col('e')>=.05)&(pl.col('e')<.95)&(pl.col('gi')>=1767225600)).with_columns(dep=pl.col('dep').cast(pl.String))
ev=B.group_by('kid').agg(pl.col('gi').min()).sort('gi','kid'); n=len(ev); q=[ev['gi'][int(n*x)] for x in(.5,.75)]; log('partidos con foto',n,[datetime.fromtimestamp(x,timezone.utc).strftime('%Y-%m-%d') for x in q])
B=B.join(ev.rename({'gi':'g0'}),on='kid').with_columns(f=pl.when(pl.col('g0')<q[0]).then(0).when(pl.col('g0')<q[1]).then(1).otherwise(2),peor=pl.max_horizontal('e',pl.col('vw').fill_null(pl.col('e')),pl.col('tarde').fill_null(pl.col('e')))+.01+.05*pl.col('e')*(1-pl.col('e')))
R=[]; GU={}
for t in('TA','TB','TC','TP'):
  for amb in('deporte','cualquiera'):
    es=ESP.filter(pl.col(t)&((pl.col('dep')!='*') if amb=='deporte' else (pl.col('dep')=='*'))); on=['w','m','dep'] if amb=='deporte' else ['w','m']; o=OPS.join(es.select(on),on=on,how='semi')
    for cp in(-360,-60,-10):
        x=o.filter(pl.col('t')<=pl.col('gi')+cp*60).with_columns(d=pl.when(pl.col('s')==0).then(1).otherwise(-1)*pl.col('e')*pl.col('sh')).group_by('mid','w').agg(pl.col('d').sum()).group_by('mid').agg(net=pl.col('d').sign().sum())
        y=B.filter(pl.col('cp')==cp).join(x,on='mid').with_columns(net=pl.when(pl.col('s')==0).then(pl.col('net')).otherwise(-pl.col('net'))*(-1 if t=='TP' else 1))
        for k in(1,2,3):
            z=y.filter(pl.col('net')>=k).sort(['kid','net','mid'],descending=[False,True,False]).unique('kid',keep='first',maintain_order=True); a=[]
            for f in(0,1,2):
                w=z.filter(pl.col('f')==f); a+=list(est(w['ret'].to_numpy(),w['kid'].to_numpy()))[::1] if len(w)>1 else [len(w),0,float('nan'),0.]
            w=z.filter(pl.col('f')==2); a.append(float((w['pago']/w['peor']-1).mean() or 0)); R.append((t,amb,cp,k,*a)); GU[t,amb,cp,k]=z
print(f"{'variante':32} ENTRENO                 ELEGIR                  CIEGO"); ap=[]
for r_ in sorted(R,key=lambda r:-min(r[7],r[11]) if r[4]>=100 and r[8]>=50 else 99):
    t,amb,cp,k,n0,_,m0,z0,n1,_,m1,z1,n2,_,m2,z2,pe=r_; pas=n0>=100 and n1>=50 and m0>0 and m1>0 and z0>1 and z1>1; ok=pas and n2>=50 and m2>0 and z2>1.65 and pe>0
    if pas: ap.append((.5*math.erfc(z2/2**.5),r_,ok))
    print(f'{t} {amb:10} {cp:5} ≥{k}'.ljust(32)+' | '.join(f'n {a:6} {100*b:+6.1f}% z {c:+5.2f}' for a,b,c in((n0,m0,z0),(n1,m1,z1),(n2,m2,z2)))+f' | peor {100*pe:+.1f}%'+(' PASA' if pas else '')+(' APRUEBA' if ok else ''))
ap.sort(key=lambda a:a[0]); bh=max([i for i,a in enumerate(ap,1) if a[0]<=.1*i/len(ap)],default=0); print('variantes',len(R),'pasan',len(ap),'aprueban',sum(a[2] for a in ap),'tras BH',bh)
import pickle; pickle.dump(GU,open(O+'/senales.pkl','wb')); log('fin')
