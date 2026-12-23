"""2.ª parte: seguir a los especialistas en el momento y describir en qué se diferencian. Uso: seguir.py <dir previas> <dir mercados.parquet> <dir salida de analiza.py>"""
import sys,os,glob,time,math,numpy as np,polars as pl
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','poly_patrones')); import base; from base import est
D,DM,O=sys.argv[1:4]; T0=time.time(); log=lambda *a:print(f'[{time.time()-T0:4.0f}s]',*a,flush=True); mes=lambda c:(c.dt.year()*12+c.dt.month()).cast(pl.Int32)
MK=base.mercados(DM).select('mid','kid','dep','mt','r0','r1','gi',m=mes(pl.from_epoch('gi'))).filter(pl.col('gi')>=1767225600)
ESP=pl.read_parquet(O+'/esp.parquet').filter(pl.col('dep')!='*'); fs=[f for f in glob.glob(D+'/*.parquet') if os.path.basename(f)[4:11]>='2025-12']
# --- descripción
N=pl.read_parquet(O+'/notas.parquet').filter(pl.col('gi')>=1767225600).with_columns(pl.col('dep').cast(pl.String),m=mes(pl.from_epoch('gi'))); C=ESP.filter('TC').select('w','m','dep').with_columns(esp=pl.lit(True))
N=N.join(C,on=['w','m','dep'],how='left').with_columns(pl.col('esp').fill_null(False),h=((pl.col('gi')-pl.col('t0'))/3600),neto=pl.col('res')/(pl.col('e')+.05*pl.col('e')*(1-pl.col('e')))-1).join(MK.select('mid','mt'),on='mid')
def tabla(c,nom):
    t=N.group_by(c,'esp').agg(n=pl.len(),punt=100*pl.col('a').mean(),neto=100*pl.col('neto').mean()); E=t.filter('esp').rename({'n':'n_e','punt':'p_e','neto':'neto_e'}).drop('esp'); R=t.filter(~pl.col('esp')).drop('esp'); x=E.join(R,on=c).with_columns(pe=100*pl.col('n_e')/pl.col('n_e').sum(),pr=100*pl.col('n')/pl.col('n').sum()).sort('n_e',descending=True).head(12)
    print(f'\n{nom:34} especialistas: %notas  puntos  neto%   resto: %notas  puntos  neto%')
    for r in x.iter_rows(named=True): print(f"  {str(r[c]):32} {r['pe']:12.1f} {r['p_e']:+8.2f} {r['neto_e']:+7.1f} {r['pr']:16.1f} {r['punt']:+8.2f} {r['neto']:+7.1f}")
N=N.with_columns(antel=pl.col('h').cut([.25,1,3,12,24,72],labels=['<15 min','15-60 min','1-3 h','3-12 h','12-24 h','1-3 días','>3 días']).cast(pl.String),precio=pl.col('e').cut([.1,.3,.45,.55,.7,.9],labels=['<0,10','0,10-0,30','0,30-0,45','0,45-0,55','0,55-0,70','0,70-0,90','>0,90']).cast(pl.String),dinero=pl.col('usd').cut([10,100,500,5000],labels=['<10 $','10-100 $','100-500 $','500-5.000 $','>5.000 $']).cast(pl.String))
for c,nm in(('dep','DEPORTE'),('mt','MERCADO'),('antel','ANTELACIÓN'),('precio','PRECIO'),('dinero','DINERO')): tabla(c,nm)
print('\ncarteras especialistas distintas',N.filter('esp')['w'].n_unique(),'notas por cartera y mes',round(N.filter('esp').group_by('w','m').len()['len'].median())); log('descripción'); del N
# --- seguir
A=pl.concat([pl.read_parquet(f) for f in fs]).unique().join(MK.select('mid','dep','m'),on='mid').sort('mid','s','t'); log('compras',len(A))
Q=A.select(key=pl.col('mid').cast(pl.Int64)*2+pl.col('s'),t=pl.col('t').cast(pl.Int64),pe='e').sort('t')
ev=MK.join(A.select('mid').unique(),on='mid',how='semi').group_by('kid').agg(pl.col('gi').min()).sort('gi','kid'); n=len(ev); q=[ev['gi'][int(n*x)] for x in(.5,.75)]
W=A.join(ESP.select('w','m','dep','TA','TB','TC'),on=['w','m','dep']).with_columns(usd=pl.col('e')*pl.col('sh')); log('compras de especialistas',len(W)); del A
V=[]
for t in('TA','TB','TC'):
    for umin in(0,500):
        w=W.filter(pl.col(t)).group_by('mid','s','w').agg(t=pl.col('t').min(),e0=pl.col('e').first(),usd=pl.col('usd').sum()) if umin==0 else W.filter(pl.col(t)).sort('t').with_columns(cu=pl.col('usd').cum_sum().over('mid','s','w')).filter(pl.col('cu')>=umin).group_by('mid','s','w').agg(t=pl.col('t').min(),e0=pl.col('e').first(),usd=pl.col('cu').max())
        w=w.sort('t').with_columns(k=pl.int_range(pl.len()).over('mid','s')+1)
        for k in(1,2,3):
            for dl in(60,300):
                x=w.filter(pl.col('k')==k).select('mid','s','e0',key=pl.col('mid').cast(pl.Int64)*2+pl.col('s'),t=pl.col('t').cast(pl.Int64)+dl).sort('t').join_asof(Q,on='t',by='key',strategy='forward',tolerance=3600).drop_nulls('pe').filter(pl.col('pe').is_between(.05,.95)).join(MK,on='mid')
                x=x.sort('t','key').unique('kid',keep='first',maintain_order=True).with_columns(c=pl.col('pe')+.01+.05*pl.col('pe')*(1-pl.col('pe')),pago=pl.when(pl.col('s')==0).then('r0').otherwise('r1'),f=pl.when(pl.col('gi')<q[0]).then(0).when(pl.col('gi')<q[1]).then(1).otherwise(2)); x=x.with_columns(ret=pl.col('pago')/pl.col('c')-1)
                for d in['TODOS']+x.group_by('dep').len().filter(pl.col('len')>=250)['dep'].to_list(): V.append(((t,umin,k,dl//60,d),x if d=='TODOS' else x.filter(pl.col('dep')==d)))
log('variantes',len(V)); rng=np.random.default_rng(4); nk=MK['kid'].max()+1
def ev_(x,ret):
    a=[]; f=x['f'].to_numpy(); 
    for i in(0,1,2): r=ret[f==i]; m=r.mean() if len(r) else 0; a+=[len(r),m,m/(r.std()/len(r)**.5) if len(r)>2 and r.std()>0 else 0]
    return a
pasa=lambda a:a[0]>=100 and a[3]>=50 and a[1]>0 and a[4]>0 and a[2]>1 and a[5]>1; apr=lambda a:pasa(a) and a[6]>=50 and a[7]>0 and a[8]>1.65
R=[(v,ev_(x,x['ret'].to_numpy()),x) for v,x in V]; az=[]
for _ in range(30):
    U=rng.random(nk); s=[ev_(x,((U[x['kid'].to_numpy()]<x['c'].to_numpy()))/x['c'].to_numpy()-1) for _,x in V]; az.append((sum(map(pasa,s)),sum(map(apr,s))))
az=np.array(az); P=sorted([(.5*math.erfc(a[8]/2**.5),v,a) for v,a,_ in R if pasa(a)],key=lambda r:r[0]); bh=max([i for i,p in enumerate(P,1) if p[0]<=.1*i/len(P)],default=0)
fm=lambda a:' | '.join(f'n {a[i]:6} {100*a[i+1]:+6.1f}% z {a[i+2]:+5.2f}' for i in(0,3,6))
print('\nTODOS LOS DEPORTES (tipo, $ mínimo, n.º cartera, minutos)'); [print('  ',str(v).ljust(34),fm(a),f"su precio {x['e0'].mean():.3f} pagado {x['pe'].mean():.3f}") for v,a,x in R if v[4]=='TODOS']
print('\nPASAN',len(P),f'(azar a la par: media {az[:,0].mean():.1f}, p95 {np.quantile(az[:,0],.95):.0f})','APRUEBAN',sum(apr(p[2]) for p in P),f'(azar {az[:,1].mean():.1f}, p95 {np.quantile(az[:,1],.95):.0f})','tras BH',bh)
for p,v,a in P[:30]: print('  ',str(v).ljust(34),fm(a),'APRUEBA' if apr(a) else '')
log('fin')
