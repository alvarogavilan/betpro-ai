"""Variantes contra la cuota (PROTOCOLO.md). mercado.py <dir> → solo ENTRENO y ELEGIR, guarda las que pasan. mercado.py <dir> ciego → abre el CIEGO solo de esas."""
import sys,warnings; warnings.filterwarnings('ignore'); sys.path.insert(0,__file__.rsplit('/',1)[0]); from base import *
D=sys.argv[1]; CI=len(sys.argv)>2; T=pd.read_pickle(D+'/T.pkl'); T=T[~T.techo&T.vA.notna()].sort_values('ini').reset_index(drop=True)
GR=['E0','SP1','I1','D1','F1']; BJ=['E2','E3','EC','SC1','SC2','SC3']; eu=T.tipo=='europa'; MK=['mas','menos','ah_loc','ah_vis','empate','fav','nofav']; V={}
G={'Europa':eu,'poco vigiladas':eu&~T['div'].isin(GR),'ING/ESC bajas':T['div'].isin(BJ)}; CD={q:cond(T,q) for q in 'cp'}
for q in 'cp':
    for c,m in CD[q].items():
        for g,k in G.items():
            for x in MK: V[f'{c} · {g} · {x} · {q}']=((m&k).values,f'{q}:{x}')
        if q=='c':
            for x in MK[4:]: V[f'{c} · países extra · {x} · c']=((m&~eu).values,f'c:{x}')
# estilo
E=T[eu]; L=pd.concat([pd.DataFrame(dict(i=E.index,eq=E.pais+E[a],t=E.HS+E.AS,k=E[b])) for a,b in(('local','HC'),('visit','AC'))]).sort_values('i',kind='stable')
for s in 'tk': L['m'+s]=L.groupby('eq')[s].transform(lambda v:v.shift(1).rolling(20,min_periods=8).mean())
for s in 'tk': T['est_'+s]=L.groupby('i')['m'+s].agg(lambda v:v.sum(min_count=2) if len(v)==2 else np.nan)
def corte(col,p,D0=T):   # corte de la fase anterior (ENTRENO usa el suyo)
    c={'E':D0[col][D0.fase=='E'].quantile(p),'L':D0[col][D0.fase=='E'].quantile(p),'C':D0[col][D0.fase=='L'].quantile(p)}; return D0.fase.map(c)
S4=['viento≥25','viento≥35','lluvia≥2','pesado≥15']
for s,n in(('t','tiros'),('k','córners')):
    hi=T['est_'+s]>=corte('est_'+s,2/3); lo=T['est_'+s]<=corte('est_'+s,1/3)
    for q in 'cp':
        for c in S4:
            for h,k in(('alto',hi),('bajo',lo)):
                for x in MK[:2]: V[f'estilo {n} {h} × {c} · {x} · {q}']=((CD[q][c]&k&eu).values,f'{q}:{x}')
# árbitro
b=T.groupby(['div','fase']); T['tar']=T.HY+T.AY+2*(T.HR+T.AR); T['dg']=T.g-T.l0; T['tem']=T.fecha.dt.year-(T.fecha.dt.month<7); T['dt']=T.tar-T.groupby(['div','tem']).tar.transform('mean')
r=T.Referee.where(T.pais.isin(['England','Scotland'])&T.Referee.notna()); T['ref']=r.astype(str).str.split(',').str[0].str.replace(r'^([A-Z])[a-z]* .*?(\w+)$',r'\1 \2',regex=True).where(r.notna())
for s in('dt','dg'):
    a=T[T.ref.notna()].groupby('ref')[s].transform(lambda v:v.shift(1).rolling(100,min_periods=20).mean()); T['r_'+s]=a
    hi=T['r_'+s]>=corte('r_'+s,.5); lo=T['r_'+s]<corte('r_'+s,.5)
    for c in S4:
        for h,k in(('alto',hi),('bajo',lo)):
            for x in MK[:2]: V[f'árbitro {"tarjetas" if s=="dt" else "goles"} {h} × {c} · {x} · c']=((CD['c'][c]&k).values,f'c:{x}')
# modelo
def X(q):
    n={'c':'A','p':'B'}[q]; v,g,t,r=T['v'+n],T['g'+n].fillna(T['v'+n]*1.7),T['t'+n],T['r'+n]; return np.c_[np.ones(len(T)),v/20,(v/20)**2,g/40,np.log1p(r),np.log1p(T.p48.fillna(0)),(t<=0)*1.,t.clip(lower=20)/10-2,((t<=1.5)&(r>=1))*1.]
from scipy.stats import poisson
for q in 'cp':
    l0=T.l0 if q=='c' else T.l0p; A=X(q); ok=np.isfinite(A).all(1)&l0.notna().values&eu.values; pu=np.full(len(T),np.nan); de={'E':['E'],'L':['E'],'C':['E','L']}
    for f in 'ELC':
        if f=='C' and not CI: continue
        k=ok&T.fase.isin(de[f]).values; w=np.zeros(A.shape[1])
        for _ in range(15):
            mu=l0.values[k]*np.exp(A[k]@w); w+=np.linalg.solve((A[k]*mu[:,None]).T@A[k],A[k].T@(T.g.values[k]-mu))
        j=ok&(T.fase==f).values; pu[j]=poisson.cdf(2,l0.values[j]*np.exp(A[j]@w))
        if f!='E': print('modelo',q,f,'coef',dict(zip(['cte','v','v2','racha','lluvia','48h','≤0','calor','nieve'],w.round(3))))
    for x,p in(('menos',pu),('mas',1-pu)):
        for u in(0,.02,.04): V[f'modelo EV>{u:.0%} · {x} · {q}']=(p*T[f'{q}_{x}'].values-1>u,f'{q}:{x}')
dia=T.fecha.values
def med(v,f): m,c=v; k=m&(T.fase==f).values; return zd(T[c].values[k],dia[k])
if not CI:
    R=[]
    for n,v in V.items():
        e,l=med(v,'E'),med(v,'L'); R.append((n,*e,*l))
    R=pd.DataFrame(R,columns='variante nE roiE zE nL roiL zL'.split()); ev=(R.nE>=60)&(R.nL>=60); R['pasa']=ev&(R.roiE>0)&(R.roiL>0)&(R.zE>1)&(R.zL>1); R.round(4).to_csv(__file__.rsplit('/',1)[0]+'/variantes.csv',index=False)
    print('variantes',len(R),'evaluables',ev.sum(),'pasan',R.pasa.sum(),f'(azar sin margen ~{.1587**2*ev.sum():.0f}; con margen de la casa, menos)'); print(R[R.pasa].round(3).to_string(index=False))
    print('\nMejores por suma de z (no pasan)'); print(R[ev&~R.pasa].assign(s=lambda d:d.zE+d.zL).nlargest(15,'s').round(3).to_string(index=False))
else:
    P=pd.read_csv(__file__.rsplit('/',1)[0]+'/variantes.csv'); P=P[P.pasa]
    for n in P.variante:
        v=V[n]; c=med(v,'C'); k=v[0]&(T.fase=='C').values&T[v[1]].notna().values; q=T[k]; a=q.groupby(q.fecha.dt.year)[v[1]].agg(['size','mean']); d=q.groupby('div')[v[1]].agg(['size','mean']); d=d[d['size']>=15]
        r=P[P.variante==n].iloc[0]; o=T[v[1].replace(':','_')+('_o' if ':ah' in v[1] else '')][k]
        print(f"\n{n}\n  ENTRENO n {r.nE} {r.roiE:+.1%} z {r.zE:+.2f} · ELEGIR n {r.nL} {r.roiL:+.1%} z {r.zL:+.2f} · CIEGO n {c[0]} {c[1]:+.1%} z {c[2]:+.2f} | años {(a['mean']>0).sum()}/{len(a)} ligas {(d['mean']>0).sum()}/{len(d)} | cuota −3 %: {c[1]-.03*(q[v[1]]>0).mul(o).mean():+.1%} → {'PASA A ROBUSTEZ' if c[1]>0 and c[2]>=2.5 and c[0]>=100 else 'NO APRUEBA'}")
        print('  por año',{y:f"{int(s)}: {m:+.1%}" for y,s,m in a.itertuples()})
