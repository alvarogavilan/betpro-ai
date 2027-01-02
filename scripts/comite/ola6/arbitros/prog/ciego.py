# CIEGO (se abre una vez) de las finalistas + intentos de tumbar + precio real de Kalshi
import sys,pickle,glob,gzip,collections; sys.path.insert(0,'/home/user/ag_datos/ola6/arbitros/prog'); from modelo import *
Z=pickle.load(open(S+'fase1.pkl','rb')); D,P,V,fin=Z['D'],Z['P'],Z['V'],Z['fin']; print('finalistas',fin); D['temp']=D.temp.astype(int); B=((D.fecha>=c2)&(D.fecha<c3)).values; C=(D.fecha>=c3).values; A=(D.fecha<c2).values; L=(D.s<18).values
PR={0:1.87,2:1.72,4:1.58}
def g(m,k=0,c=None,d=0): c=c or PR[k]; x=D[m]; t=x.to+k-d; return np.where(x.pts<t,c-1,np.where(x.pts>t,-1.,0.))
def est(u,f):
    n=len(u); m=u.mean(); d=pd.DataFrame(dict(u=u-m,f=f)).groupby('f').u.sum(); return n,100*(u>0).sum()/max((u!=0).sum(),1),100*m,m/(np.sqrt((d**2).sum())/n)
def t(m,**k): 
    if m.sum()<5: return f'n {m.sum()}'
    u=g(m,**k); e=est(u,D.fecha[m].values); return f'n {e[0]:4d} acierta {e[1]:.1f}% ROI {e[2]:+5.1f}% z{e[3]:+.2f} gana {u.sum():+.1f}'
real=lambda m:100*V['A M0 10%'][2][m].mean()
m0=V['A M0 10%'][0]
for n in ['A M0 10%']+fin:
    m=V[n][0]; print('\n=====',n)
    for e,x in(('ENTRENO',A),('ELEGIR',B),('CIEGO',C),('2018-26',~A)): print(f'  {e:8s}',' | '.join(f'+{k} {t(m&x,k=k)}' for k in PR),f'| cuota de cierre {real(m&x):+.1f}%')
    if n!='A M0 10%':
        for e,x in(('ELEGIR',B),('CIEGO',C),('2018-26',~A)): print(f'  {e}: AÑADE',t(m&~m0&x),'| QUITA',t(m0&~m&x),'| comunes',t(m&m0&x))
    y=D[m&~A]; print('  por temporada',' '.join(f'{q}:{100*g(m&~A&(D.temp==q).values).mean():+.0f}%({(m&~A&(D.temp==q).values).sum()})' for q in sorted(y.temp.unique())),'| meses con 1 o más:',y.fecha.dt.to_period('M').nunique())
    for e,x in(('ELEGIR',B),('CIEGO',C)): print(f'  {e} línea 1 punto peor:',t(m&x,d=1))
    me=pd.Series(g(m&~A)).groupby(y.fecha.dt.strftime('%Y-%m').values).sum(); s=g(m&~A).cumsum(); print('  meses verdes',round(100*(me>0).mean()),'% peor racha',round((np.maximum.accumulate(np.r_[0,s])-np.r_[0,s]).max(),1),'importes')
    for e,x in(('CIEGO',C),('2018-26',~A)):
        q=D[m&x].assign(u=g(m&x)); r=q.assign(r=q.refs.str.split('|')).explode('r').groupby('r').u.sum().nlargest(10).index; dd=q.groupby('fecha').u.sum().nlargest(5).index
        print(f'  {e} sin los 10 mejores árbitros',t(m&x&~D.refs.apply(lambda z:any(i in r for i in z.split('|'))).values),'| sin los 5 mejores días',t(m&x&~D.fecha.isin(dd).values)); h=D.h.where(~D.neu,'neutral')
# azar: tríos barajados dentro del mismo mes (sus 4 tendencias viajan juntas); la fórmula y el corte no cambian
for n in fin:
    q=n.split()[1]; lim=99 if q in('M0','M2') else 18; F=FS[q]; f=fit(D[A&(D.s<lim).values],F); cu=D[V[n][0]&~A]; cut=np.quantile(P[q][A&L],int(n.split()[2].strip('%'))/100); X=D[~A&L].reset_index(drop=True); ym=X.fecha.dt.strftime('%Y%m').values; rng=np.random.default_rng(6); ts=[c for c in F if c.startswith('r_')]; G=np.where(X.pts<X.to,.87,np.where(X.pts>X.to,-1.,0.)); o=[]
    ix=[np.flatnonzero(ym==k) for k in np.unique(ym)]; ci=(X.fecha>=c3).values
    for _ in range(300):
        pe=np.arange(len(X)); 
        for i in ix: pe[i]=rng.permutation(i)
        Y=X.copy(); Y[ts]=X[ts].values[pe]; Y['x1']=Y.r_fta_rec*Y.e_r_fta; Y['x2']=Y.r_fou_rec*Y.e_r_fou; s=f(Y)<=cut; o.append((G[s].mean(),G[s&ci].mean()))
    o=np.array(o); v=(g(V[n][0]&~A).mean(),g(V[n][0]&C).mean()); print(f'\nazar {n}: media {100*o.mean(0)[0]:+.1f}% / ciego {100*o.mean(0)[1]:+.1f}%; iguala 2018-26 {(o[:,0]>=v[0]).mean():.3f}, ciego {(o[:,1]>=v[1]).mean():.3f}')
# precio real de Kalshi, minuto 4
H=pd.read_pickle('/home/user/ag_datos/basket_vivo/h_m.pkl'); H['id']=H.id.astype(str); H['k']=pd.to_datetime(H.f).dt.strftime('%y%b%d').str.upper()+H.aa+H.ha; H=H.drop_duplicates('k').set_index('k'); K=collections.defaultdict(list); sin=0
for fi in glob.glob('/home/user/ag_datos/basket_vivo/k/bvivo__KXNCAAMBTOTAL_*'):
    for l in gzip.open(fi,'rt'):
        r=json.loads(l); e=r['k'].split('-')[1]
        if e not in H.index: sin+=1; continue
        w=H.at[e,'ini']+240; v=[x for x in r['m'] if x[0]<=w]
        if v and w-v[-1][0]<=900 and r['y'] not in(None,''): K[H.at[e,'id']].append((r['L'],v[-1][1]/100,v[-1][2]/100,float(r['y'])))
print('\nKalshi: partidos con precio al minuto 4',len(K),'líneas sin emparejar',sin); I=D.reset_index(drop=True)
for n in ['todos <18']+['A M0 10%']+fin:
    m=(L&~A) if n[0]=='t' else V[n][0]&~A
    for k in(0,2,4):
        R=[]
        for r in I[m].itertuples():
            c=[x for x in K.get(r.id,[]) if x[1]>0 and x[2]-x[1]<=.08]
            if not c: continue
            x=min(c,key=lambda z:abs(z[0]-r.to-k))
            if abs(x[0]-r.to-k)>1: continue
            p=1-x[1]; p+=.07*p*(1-p); R.append(((1-x[3])/p-1,r.fecha,p))
        if len(R)>10: u=np.array([x[0] for x in R]); e=est(u,[x[1] for x in R]); print(f'  {n} +{k}: n {e[0]} acierta {e[1]:.1f}% ROI {e[2]:+.1f}% z{e[3]:+.2f} cuota media {1/np.mean([x[2] for x in R]):.2f}')
# hechos: equipos (familia E) en el ciego NO se abre: no puede aprobar
