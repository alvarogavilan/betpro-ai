"""Anexo de PROTOCOLO.md. Uso: anexo.py <tabla.pkl> <x3.pkl de campos67>"""
import sys,gzip,json,glob,collections,numpy as np,pandas as pd
from examen import U,liq,st,tx
M='/home/user/ag_datos/ola3_uni_mercados/'; X3=pd.read_pickle(sys.argv[2]).drop_duplicates('id').set_index('id'); dv=U.dv.where(U.dv.notna(),U.id.map(X3.dv)); v4=dv<=-10; fr=U.x<=-7.8; c=U.fase==3; r=U.dpr>=8; L=liq(U,'Menos'); f=lambda m:tx(st(L[m],U.dd)); nt=~(v4|fr)
print('1. ciego sin V4 (101 campos) ni frío raro',f(c&r&nt),'| 2026',f(c&r&nt&(U.y==2026)),'| todo',f(r&nt),'| solapan',int((r&~nt).sum()),'de',int(r.sum()),'| con orientación conocida y sin V4',f(r&nt&dv.notna()),'| sin orientación',f(r&nt&dv.isna()))
P={k:v for k,v in np.load(M+'part.npz').items()}; N={k:v for k,v in np.load(M+'norm.npz').items()}; la,lo=P['lat'],P['lon']; pi={(a,int(b)):i for i,(a,b) in enumerate(zip(P['r'],P['f']))}; nd=pd.to_datetime(N['r'],format='%Y%m%d')+pd.Timedelta(days=1); ny,nj,nh=nd.year.values,nd.dayofyear.values,N['f']-12
def campo(T):
    T=pd.Timestamp(T); run=(T-pd.Timedelta(hours=8)).normalize()-pd.Timedelta(hours=12); i=pi.get((run.strftime('%Y%m%d'),round((T.round('h')-run)/pd.Timedelta(hours=1))))
    if i is None or np.isnan(P['pr'][i]).all(): return None
    H=T.hour+24*(T.hour<9.5); m=(abs(nj-(T-pd.Timedelta(hours=8)).dayofyear)<=12)&(ny!=T.year)&(nh==(19 if H<21 else 23)); return (P['pr'][i]-np.nanmean(N['pr'][m],axis=0))/100
dist=lambda a,b:np.hypot((la-a)*111,(lo-b)*90); g=np.random.default_rng(7); q=U[L.notna()]; CP={t:campo(t) for t in q.t.unique()}; ok=[]
K=[(i,CP[q.t[i]],dist(q.lat[i],q.lon[i])) for i in q.index if CP[q.t[i]] is not None]; I=np.array([k[0] for k in K]); u=L[I].values
def plac(a,b,n=500):
    C=[k[1][(k[2]>a)&(k[2]<b)] for k in K]; z=[]
    for _ in range(n):
        d=np.array([x[g.integers(len(x))] if len(x) else np.nan for x in C]); z.append(u[d>=8].mean()*100)
    return np.array(z)
rl=u[r[I].values].mean()*100
for n,a,b in(('lejos > 1.500 km',1500,1e5),('300-800 km',300,800)): z=plac(a,b); print(f'2. placebo {n}: real {rl:+.1f} · media {z.mean():+.1f} · p99 {np.percentile(z,99):+.1f} · igualan {np.mean(z>=rl):.3f}')
# 3. partidos sin cuota
con=set(U.gid[U.to_a.notna()]); casa=U[~U.neu.fillna(False).astype(bool)].groupby('hid')[['lat','lon']].agg(lambda s:s.mode().iloc[0] if s.notna().any() else np.nan); R=[]
GF=None
for fi in glob.glob(M+'beisuni3*.gz'):
    for l in gzip.open(fi,'rt'):
        o=json.loads(l); h,a=o['eq']['home'],o['eq']['away']
        if not o['fin'] or not(o['per'] or 0)>=7: continue
        try: R.append(dict(id=o['id'],y=int(o['d'][:4]),t=pd.Timestamp(o['t']),h=h['id'],a=a['id'],neu=bool(o['neu']),R=float(h['pts'])+float(a['pts']),per=o['per']))
        except (TypeError,ValueError): pass
R=pd.DataFrame(R).drop_duplicates('id'); R['sin']=~R.id.isin(con); R=R[(R.R>0)].reset_index(drop=True); e=pd.Series(R.R.mean(),R.index); kh,ka=R.y.astype(str)+R.h,R.y.astype(str)+R.a; A=collections.defaultdict(float)
for _ in range(8):   # efecto de cada equipo y temporada, encogido (8 partidos)
    for k,w in(('h',(kh,ka)),):
        s=pd.concat([pd.DataFrame(dict(k=x,d=R.R-R.R.mean()-o_.map(A).fillna(0).values)) for x,o_ in((kh,ka),(ka,kh))]).groupby('k').d.agg(['sum','count']); A=(s['sum']/(s['count']+8)).to_dict(); A=pd.Series(A)
R['res']=R.R-R.R.mean()-kh.map(A).fillna(0)-ka.map(A).fillna(0); ix={(round(float(a),2),round(float(b),2)):i for i,(a,b) in enumerate(zip(la,lo))}; AZ={**X3.groupby('hid').az.first().to_dict(),**U[U.az.notna()].groupby('hid').az.first().to_dict()}
Z=[np.load(f) for f in sorted(glob.glob('/home/user/ag_datos/vuni/n_*.npz'))]; zR=np.concatenate([z['R'] for z in Z]); zy,zd,zh=(np.concatenate([z[k] for z in Z]) for k in('y','dia','h')); CP2={}; o=[]
for w in R.itertuples():
    k=ix.get((round(casa.lat[w.h],2),round(casa.lon[w.h],2))) if w.h in casa.index and casa.lat[w.h]==casa.lat[w.h] and not w.neu else None
    if w.t not in CP2: CP2[w.t]=campo(w.t)
    o.append(CP2[w.t][k] if k is not None and CP2[w.t] is not None else np.nan)
R['dpr']=o; R['dd']=(R.t-pd.Timedelta(hours=8)).dt.date
def me(m):
    x=R[m&R.dpr.notna()]; d=x.res-x.res.mean()*0; s=((d-d.mean()).groupby(x.dd).sum()**2).sum()**.5/len(x); return d.mean(),s,len(x)
for n,m in(('SIN cuota',R.sin),('con cuota',~R.sin)):
    a,b=me(m&(R.dpr>=8)),me(m&(R.dpr<8)); lw=me(m&(R.dpr<=-8)); print(f'3. {n}: presión ≥ +8: {a[0]:+.2f} carreras (n {a[2]}) · resto {b[0]:+.2f} (n {b[2]}) · diferencia {a[0]-b[0]:+.2f} z {(a[0]-b[0])/np.hypot(a[1],b[1]):+.2f} · presión ≤ −8 {lw[0]:+.2f} (n {lw[2]})',{y:round(me(m&(R.dpr>=8)&(R.y==y))[0]-me(m&(R.dpr<8)&(R.y==y))[0],2) for y in(2024,2025,2026)})
D=U[L.notna()&U.dpr.notna()].copy(); D['e']=(D.pts-D.to_a).clip(-12,12); D['dv_']=dv[D.index].fillna(0); D['dt']=D.x; D['lnoc']=(D.h>=18)*1.; cc=['dpr','dt','dv_','dgu','drh','lnoc']
def ols(D,cc):
    X=np.column_stack([np.ones(len(D))]+[D[k].fillna(0) for k in cc]+[(D.t.dt.month==m)*1. for m in(3,4,5,6)]+[(D.y==y)*1. for y in(2025,2026)]); b,*_=np.linalg.lstsq(X,D.e,rcond=None); s=D.e.values-X@b; iX=np.linalg.pinv(X.T@X); S=pd.DataFrame(X*s[:,None]).groupby(D.dd.values).sum().values; V=iX@S.T@S@iX; return {k:(round(b[i+1],3),round(b[i+1]/V[i+1,i+1]**.5,2)) for i,k in enumerate(cc)}
print('4. regresión (coef, z):',ols(D,cc),'\n   solo presión',ols(D,['dpr']),'| solo sin cortes: ciego',ols(D[D.fase==3],cc)['dpr']); D['alto']=(D.dpr>=8)*1.; print('   escalón ≥ 8 con lo demás',ols(D,['alto']+cc[1:])['alto'])
w=L[c&r].dropna(); best=w.groupby(U.hid).sum().sort_values().index[-3:]; zo=U.dd.astype(str)+(U.lat/5).round().astype(str)+(U.lon/6).round().astype(str); print('5. sin los 3 mejores campos',tx(st(w[~U.hid[w.index].isin(best)],U.dd)),'| por día y zona',tx(st(w,zo)),'| días',U.dd[w.index].nunique())
print('mes',{m:f(r&(U.t.dt.month==m)) for m in(2,3,4,5,6)})
