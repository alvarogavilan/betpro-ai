"""Une partidos + previsión + cuotas y calcula el rendimiento por unidad de cada apuesta. Uso (import): T=cargar(dir)"""
import sys,os,json,importlib.util
import numpy as np,pandas as pd
AQ=os.path.dirname(os.path.abspath(__file__))
def pot(*o):   # prob. sin margen (potencia)
    q=np.array([1/np.where(x>1,x,np.nan) for x in o]); k=np.ones(q.shape[1])
    for _ in range(25): k=k-((q**k).sum(0)-1)/((q**k)*np.log(q)).sum(0)
    return q**k
def prim(T,*c):
    r=pd.Series(np.nan,index=T.index)
    for x in c: v=T[x[0]]*(1-x[1]) if isinstance(x,tuple) else T[x]; r=r.where(r>1,v.where(v>1.01))
    return r
def ah(m,l,o):   # beneficio por unidad; m=margen del lado + , l=hándicap del lado
    g=0
    for d in(-.25,.25):
        x=np.where((l*4)%2==1,l+d,l); s=m+x; g=g+.5*np.where(s>0,o-1,np.where(s<0,-1.,0.))
    return np.where(np.isfinite(l)&(o>1),g,np.nan)
def lam(pu):
    L=np.linspace(.3,7,3000); U=np.exp(-L)*(1+L+L*L/2); return np.interp(-pu,-U,L)
def cargar(D,min_fecha=None):
    T=pd.read_pickle(D+'/partidos.pkl'); T=T[T.lat.notna()&~T.excl].copy(); A=(T.ini-pd.Timedelta(hours=6)).dt.normalize()
    B=T.fecha-pd.to_timedelta(T.fecha.dt.dayofweek.map({4:0,5:1,6:2,0:3,1:0,2:1,3:2}),unit='D'); P={};R={}
    for l in open(D+'/previsto.jsonl'):
        x=json.loads(l)
        for k,s,*v in x['q']: P[x['d']+'|'+k]=v
        for a,b,v in x['l24']: R[(x['d'],a,b)]=v
    la,lo=T.lat.round(3),T.lon.round(3)
    for n,run in(('A',A),('B',B)):
        s=(3*np.round(((T.ini-run).dt.total_seconds()/3600+1)/3)).clip(lower=3).astype(int)
        q=[P.get(f'{r}|{a}|{b}|{c}') if (n=='A' or t=='europa') else None for r,a,b,c,t in zip(run.dt.strftime('%Y%m%d'),la,lo,s,T.tipo)]
        M=pd.DataFrame([[None]*5 if z is None else z for z in q],index=T.index,columns=list('uvgtp')).astype(float)
        T['v'+n]=np.hypot(M.u,M.v)*3.6; T['g'+n]=M.g*3.6; T['t'+n]=M.t-273.15; T['r'+n]=M.p
    r1,r2=[[R.get((d,a,b)) for d,a,b in zip((A-pd.Timedelta(days=k)).dt.strftime('%Y%m%d'),la,lo)] for k in(1,2)]
    T['p48']=np.array(r1,float)+np.array(r2,float)
    sys.path.insert(0,D+'/pip'); from global_land_mask import globe
    U=T[['lat','lon']].drop_duplicates(); mar=[]
    for a,b in U.itertuples(index=False):
        y,x=np.meshgrid(np.linspace(-8/111,8/111,17),np.linspace(-1,1,17)*8/111/np.cos(np.radians(a))); k=(y*111)**2+(x*111*np.cos(np.radians(a)))**2<=64
        mar.append(bool((~globe.is_land(a+y[k],b+x[k])).mean()>.08))
    U['mar']=mar; T=T.reset_index().merge(U,on=['lat','lon'],how='left').set_index('index')
    sp=importlib.util.spec_from_file_location('estadios',AQ+'/../../cesped_artificial/estadios.py'); E=importlib.util.module_from_spec(sp); sp.loader.exec_module(E); T.attrs['E']=None; T['art']=artificial(T,E)
    T['g']=T.gl+T.gv; T['fase']=np.where(T.fecha<'2019-07-01','E',np.where(T.fecha<'2023-01-01','L','C')); T['era']=T.fecha>='2019-07-01'
    # justa: cierre Pinnacle, si no media de cierre, si no media previa
    T['oO']=np.nan; T['oU']=np.nan
    for a,b in(('PC>2.5','PC<2.5'),('AvgC>2.5','AvgC<2.5'),('Avg>2.5','Avg<2.5'),('BbAv>2.5','BbAv<2.5')):   # pareja de la misma casa
        ok=(T[a]>1)&(T[b]>1)&T.oO.isna(); T['oO']=T.oO.where(~ok,T[a]); T['oU']=T.oU.where(~ok,T[b])
    T['pu']=pot(T.oO.values,T.oU.values)[1]; T['l0']=lam(T.pu)
    a,b=pd.Series(np.nan,index=T.index),pd.Series(np.nan,index=T.index)   # lo mismo solo con cuotas previas (para apostar a la previa sin fuga)
    for x,y in(('P>2.5','P<2.5'),('Avg>2.5','Avg<2.5'),('BbAv>2.5','BbAv<2.5')): ok=(T[x]>1)&(T[y]>1)&a.isna(); a=a.where(~ok,T[x]); b=b.where(~ok,T[y])
    T['l0p']=lam(pot(a.values,b.values)[1])
    O=pd.DataFrame(np.nan,index=T.index,columns=list('HDA'))
    for x in('PSC','AvgC','PS','Avg','BbAv'):
        q=T[[x+c for c in 'HDA']].where(lambda z:z>1.0); q.columns=list('HDA'); O=O.where(O.notna().all(axis=1),q)
    p=pot(*(O[c].values for c in 'HDA')); T['ph'],T['pd'],T['pa']=p
    # cuotas de apuesta: c=cierre, p=previa
    e=T.era; EUR=T.tipo=='europa'
    T['c_mas']=prim(T,'B365C>2.5').where(e,prim(T,('BbAv>2.5',.01))); T['c_menos']=prim(T,'B365C<2.5').where(e,prim(T,('BbAv<2.5',.01)))
    T['p_mas']=prim(T,'B365>2.5').where(e,prim(T,('BbAv>2.5',.01))); T['p_menos']=prim(T,'B365<2.5').where(e,prim(T,('BbAv<2.5',.01)))
    R_={}
    for q in 'cp':
        R_[q,'mas']=np.where(T[q+'_mas']>1,np.where(T.g>2.5,T[q+'_mas']-1,-1.),np.nan); R_[q,'menos']=np.where(T[q+'_menos']>1,np.where(T.g<2.5,T[q+'_menos']-1,-1.),np.nan)
        l=(T.AHCh if q=='c' else T.AHh).where(e,T.BbAHh); oh=prim(T,'B365CAHH' if q=='c' else 'B365AHH').where(e,prim(T,('BbAvAHH',.01))); oa=prim(T,'B365CAHA' if q=='c' else 'B365AHA').where(e,prim(T,('BbAvAHA',.01)))
        T[q+'_ahl']=l; T[q+'_ah_loc_o']=oh; T[q+'_ah_vis_o']=oa
        R_[q,'ah_loc']=ah((T.gl-T.gv).values,l.values,oh.values); R_[q,'ah_vis']=ah((T.gv-T.gl).values,-l.values,oa.values)
        o={x:(prim(T,'B365C'+x,'PSC'+x) if q=='c' else prim(T,'B365'+x)) for x in 'HDA'}; fav=o['H']<=o['A']; w=np.sign(T.gl-T.gv)
        R_[q,'empate']=np.where(o['D']>1,np.where(w==0,o['D']-1,-1.),np.nan)
        R_[q,'fav']=np.where((o['H']>1)&(o['A']>1),np.where(fav,np.where(w>0,o['H']-1,-1.),np.where(w<0,o['A']-1,-1.)),np.nan)
        R_[q,'nofav']=np.where((o['H']>1)&(o['A']>1),np.where(~fav,np.where(w>0,o['H']-1,-1.),np.where(w<0,o['A']-1,-1.)),np.nan)
        T[q+'_empate']=o['D']; T[q+'_fav']=np.minimum(o['H'],o['A']); T[q+'_nofav']=np.maximum(o['H'],o['A'])
    for (q,m),v in R_.items(): T[f'{q}:{m}']=v
    return T
def artificial(T,E):
    y=T.fecha.dt.year.where((T.fecha.dt.month>=7)|(T.tipo=='nueva'),T.fecha.dt.year-1); c={}
    return [c[k] if k in c else c.setdefault(k,E.superficie(*k)) for k in zip(T.pais,T.local,y,T['div'])]
def cond(T,q):
    n=q if q in 'AB' else {'c':'A','p':'B'}[q]; v,g,t,r=(T[x+n] for x in 'vgtr'); mar=T.mar
    ar=T.art==1
    return {'viento≥25':v>=25,'viento≥35':v>=35,'viento≥45':v>=45,'racha≥50':g>=50,'racha≥65':g>=65,'racha≥80':g>=80,'lluvia≥2':r>=2,'lluvia≥5':r>=5,'lluvia≥10':r>=10,'nieve/hielo':(t<=1.5)&(r>=1),
     '≤0°C':t<=0,'≤−5°C':t<=-5,'≥27°C':t>=27,'≥30°C':t>=30,'pesado≥15':T.p48>=15,'pesado≥30':T.p48>=30,'temporal':(v>=25)&(r>=2),'mar+viento≥25':mar&(v>=25),'mar+viento≥35':mar&(v>=35),'artificial+≤3°C/lluvia':ar&((t<=3)|(r>=2))}
def zd(x,d):   # media y z agrupando por día
    x=np.asarray(x,float); k=np.isfinite(x); x=x[k]; d=np.asarray(d)[k]; n=len(x)
    if n<5: return n,np.nan,np.nan
    m=x.mean(); s=pd.Series(x-m).groupby(d).sum(); se=(s**2).sum()**.5/n; return n,m,m/se if se>0 else np.nan
