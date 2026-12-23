"""3.ª parte: ofertas al precio del especialista. Uso: oferta.py <dir previas> <dir mercados.parquet> <dir salida de analiza.py>"""
import sys,os,glob,time,math,numpy as np,polars as pl
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','poly_patrones')); import base
D,DM,O=sys.argv[1:4]; T0=time.time(); log=lambda *a:print(f'[{time.time()-T0:4.0f}s]',*a,flush=True); mes=lambda c:(c.dt.year()*12+c.dt.month()).cast(pl.Int32)
MK=base.mercados(DM).select('mid','kid','dep','r0','r1','gi',m=mes(pl.from_epoch('gi'))).filter(pl.col('gi')>=1767225600)
ESP=pl.read_parquet(O+'/esp.parquet').filter(pl.col('dep')!='*'); fs=[f for f in glob.glob(D+'/*.parquet') if os.path.basename(f)[4:11]>='2025-12']
A=pl.concat([pl.read_parquet(f) for f in fs]).unique().join(MK.select('mid','dep','m'),on='mid')
ev=MK.join(A.select('mid').unique(),on='mid',how='semi').group_by('kid').agg(pl.col('gi').min()).sort('gi','kid'); n=len(ev); q=[ev['gi'][int(n*x)] for x in(.5,.75)]
W=A.join(ESP.select('w','m','dep','TA','TB','TC'),on=['w','m','dep']); NO=A.filter(pl.col('mid').hash(5)%4==0).join(ESP.select('w','m','dep'),on=['w','m','dep'],how='anti').join(W.select('mid').unique(),on='mid',how='semi')
# ventas del lado s = compras del contrario: precio del lado = 1 − e
VE=A.select(key=pl.col('mid').cast(pl.Int64)*2+(1-pl.col('s')),t=pl.col('t').cast(pl.Int64),pv=1-pl.col('e')).sort('key','t'); del A
vk=VE['key'].to_numpy(); vt=VE['t'].to_numpy(); vp=VE['pv'].to_numpy(); from numba import njit
@njit
def llena(k,t,p,vk,vt,vp):
    o=np.zeros(len(k),np.int64)
    for i in range(len(k)):
        a=np.searchsorted(vk,k[i],side='left'); b=np.searchsorted(vk,k[i],side='right'); j=a+np.searchsorted(vt[a:b],t[i],side='left')
        while j<b:
            if vp[j]<=p[i]-.005: o[i]=vt[j]; break
            j+=1
    return o
log('listo',len(W),len(NO))
def una(X,umin,k):
    w=X.sort('t').with_columns(cu=(pl.col('e')*pl.col('sh')).cum_sum().over('mid','s','w')).filter(pl.col('cu')>=umin).group_by('mid','s','w').agg(t=pl.col('t').min().cast(pl.Int64),e0=pl.col('e').first()).sort('t','w').with_columns(k=pl.int_range(pl.len()).over('mid','s')+1).filter((pl.col('k')==k)&pl.col('e0').is_between(.05,.95))
    x=w.with_columns(key=pl.col('mid').cast(pl.Int64)*2+pl.col('s')); tl=llena(x['key'].to_numpy(),x['t'].to_numpy()+60,x['e0'].to_numpy(),vk,vt,vp); tot=len(x)
    x=x.with_columns(tl=pl.Series(tl)).filter(pl.col('tl')>0).join(MK,on='mid').sort('t','key').unique('kid',keep='first',maintain_order=True).with_columns(pago=pl.when(pl.col('s')==0).then('r0').otherwise('r1'),f=pl.when(pl.col('gi')<q[0]).then(0).when(pl.col('gi')<q[1]).then(1).otherwise(2))
    g=lambda c:pl.col('pago')*(1+(1/pl.col('e0')-1)*(1-c))-1
    return x.with_columns(ret=g(.05),r2=g(.02)),tot
def fa(x,r='ret'):
    a=[]; f=x['f'].to_numpy(); v=x[r].to_numpy()
    for i in(0,1,2): z=v[f==i]; m=z.mean() if len(z) else 0; a+=[len(z),m,m/(z.std()/len(z)**.5) if len(z)>2 and z.std()>0 else 0]
    return a
fm=lambda a:' | '.join(f'n {a[i]:6} {100*a[i+1]:+6.1f}% z {a[i+2]:+5.2f}' for i in(0,3,6)); R=[]
for t in('TA','TB','TC'):
    for umin in(0,500):
        for k in(1,2):
            x,tot=una(W.filter(pl.col(t)),umin,k)
            print(f'{t} ≥{umin} $ cartera {k}'.ljust(24),fm(fa(x)),f'| al 2 %: {100*x.filter(pl.col("f")==2)["r2"].mean():+.1f}% | aceptadas de {tot} señales')
            for d in['TODOS']+x.group_by('dep').len().filter(pl.col('len')>=200)['dep'].to_list(): R.append(((t,umin,k,d),fa(x if d=='TODOS' else x.filter(pl.col('dep')==d))))
for umin in(0,500):
    x,tot=una(NO,umin,1); print(f'CONTROL ≥{umin} $'.ljust(24),fm(fa(x)))
    if umin==0:
        for (d,),y in sorted(x.group_by('dep'),key=lambda a:-len(a[1]))[:6]: print('   control',d.ljust(12),fm(fa(y)))
pasa=lambda a:a[0]>=100 and a[3]>=50 and a[1]>0 and a[4]>0 and a[2]>1 and a[5]>1; P=sorted([(.5*math.erfc(a[8]/2**.5),v,a) for v,a in R if pasa(a)],key=lambda r:r[0]); bh=max([i for i,p in enumerate(P,1) if p[0]<=.1*i/len(P)],default=0)
print('variantes',len(R),'PASAN',len(P),f'(azar a la par ≈ {len(R)*.0252:.0f})','APRUEBAN',sum(p[2][6]>=50 and p[2][7]>0 and p[2][8]>1.65 for p in P),'tras BH',bh); [print('  ',str(v).ljust(30),fm(a)) for p,v,a in P[:25]]
print('tenis y esports'); [print('  ',str(v).ljust(30),fm(a)) for v,a in R if v[3] in('tenis','esports') and v[1]==0]; log('fin')
