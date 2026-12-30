"""Uso: estudio.py <ncaab_lineas.pkl>   Ver PROTOCOLO.md. A = regla activa; B = árbitro sin el efecto de los equipos; C = B sin el efecto de sus compañeros."""
import sys,os,numpy as np,pandas as pd
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','nba_estructural')); from arbitros import tendencias
D=pd.read_pickle(sys.argv[1]).sort_values(['fecha','t']).reset_index(drop=True); D['pts']=D.ph+D.pa
D.loc[D.fta<=0,'fta']=np.nan; D.loc[D.fouls<=0,'fouls']=np.nan
def mp(c):
    g=D.groupby(['temp','fecha'])[c].agg(['sum','count']).groupby(level=0).cumsum().groupby(level=0).shift(1); return D.join((g['sum']/g['count']).rename('x'),on=['temp','fecha'])['x']
D['r_fta']=D.fta-mp('fta'); D['r_fou']=D.fouls-mp('fouls'); M=('r_fta','r_fou')
L=pd.concat([D[['fecha','temp','id','h',*M]].rename(columns={'h':'e'}),D[['fecha','temp','id','a',*M]].rename(columns={'a':'e'})]).sort_values(['fecha','id'])
for m in M:
    s=L[m].fillna(0); n=L[m].notna().astype(float); L['S']=s; L['N']=n; L['e_'+m]=(L.groupby(['temp','e']).S.cumsum()-s)/(L.groupby(['temp','e']).N.cumsum()-n+6)
D=D.join(L.groupby('id')[['e_r_fta','e_r_fou']].sum(),on='id')
for m in M: D['l'+m]=D[m]-D['e_'+m]
TA=tendencias(D,list(M),k=20.,lam=.98); TB=tendencias(D,['l'+m for m in M],k=20.,lam=.98).rename(columns=lambda c:c[1:])
def companeros(k=20.,lam=.98):
    """como tendencias(), pero a cada árbitro se le quita la tendencia (de carrera) previa de los otros"""
    out={f'{m}_{s}':np.full(len(D),np.nan) for m in M for s in('car','rec')}; refs=[s.split('|') if s else [] for s in D.ofic_s.fillna('').values]; f=D.fecha.values; i=0; n=len(D)
    S={m:{} for m in M}; N={m:{} for m in M}; SR={m:{} for m in M}; NR={m:{} for m in M}; v={m:D['l'+m].values for m in M}
    while i<n:
        j=i
        while j<n and f[j]==f[i]: j+=1
        P={}
        for g in range(i,j):
            if len(refs[g])<2: continue
            for m in M:
                c=[S[m].get(r,0.)/(N[m].get(r,0.)+k) for r in refs[g]]; P[g,m]=c; out[m+'_car'][g]=sum(c); out[m+'_rec'][g]=sum(SR[m].get(r,0.)/(NR[m].get(r,0.)+k) for r in refs[g])
        for g in range(i,j):
            for m in M:
                x=v[m][g]
                if x!=x: continue
                c=P.get((g,m),[0.]*len(refs[g])); tot=sum(c)
                for r,ci in zip(refs[g],c):
                    y=x-(tot-ci); S[m][r]=S[m].get(r,0.)+y; N[m][r]=N[m].get(r,0.)+1; SR[m][r]=SR[m].get(r,0.)*lam+y; NR[m][r]=NR[m].get(r,0.)*lam+1
        i=j
    return pd.DataFrame(out,index=D.index)
TC=companeros(); ok=(TA.r_fta_nmin>=15).values; c2,c3,fin=[pd.Timestamp(x) for x in('2018-12-16','2021-08-01','2026-12-14')]
D['q']=D.qu.where(D.qu.between(1.5,2.5),1/1.1+1); D['u']=np.where(D.pts<D.to,D.q-1,np.where(D.pts>D.to,-1.,0.)); D['z']=D.pts-D.to; D['abs_sp']=D.sp.abs()
F=['r_fta_rec','r_fou_rec','r_fta_car','r_fou_car','e_r_fta','e_r_fou','to','abs_sp','x1','x2']; T={'A':TA,'B':TB,'C':TC}
base=ok&D.to.between(90,220)&(D.pts>=70)&TA.r_fta_rec.notna()&D.sp.notna()&(D.fecha<=fin)
print('partidos con trío y línea',base.sum(),'| antes / después de dic-2018',(base&(D.fecha<c2)).sum(),(base&(D.fecha>=c2)).sum())
print('1) ¿Predice el pitido? correlación de la tendencia del trío con lo que se pita (residuo sin equipos)')
for per,k in(('antes',D.fecha<c2),('después',D.fecha>=c2)):
    for n,t in T.items(): print('  ',per,n,' '.join(f"{m}: car {D['l'+m][base&k].corr(t[m+'_car'][base&k]):.4f} rec {D['l'+m][base&k].corr(t[m+'_rec'][base&k]):.4f}" for m in M))
def fit(a,l=200.):
    X=a[F].values; mu,sd=X.mean(0),X.std(0); X=(X-mu)/sd; y=a.z.clip(-45,45).values; b=np.linalg.solve(X.T@X+l*np.eye(len(F)),X.T@(y-y.mean())); return lambda q:y.mean()+((q[F].values-mu)/sd)@b,b
def inf(u):
    u=np.asarray(u,float); return f'n {len(u):5d} {100*(u>0).sum()/max((u!=0).sum(),1):.1f}% ROI {100*u.mean():+.1f}% z {u.mean()/(u.std(ddof=1)/len(u)**.5):+.2f}' if len(u)>9 else f'n {len(u)}'
SEL={}; print('2) Menos, 10 % más bajo')
for n,t in T.items():
    V=D[base].copy()
    for c in F[:4]: V[c]=t.loc[V.index,c]
    V['x1']=V.r_fta_rec*V.e_r_fta; V['x2']=V.r_fou_rec*V.e_r_fou; V=V.dropna(subset=F); A,B=V[V.fecha<c2].copy(),V[V.fecha>=c2].copy(); A['p']=np.nan
    for s in sorted(A.temp.unique()): m=A.temp==s; A.loc[m,'p']=fit(A[~m])[0](A[m])
    u=A.p.quantile(.10); B['p']=fit(A)[0](B); a,b=A[A.p<=u],B[B.p<=u]; SEL[n]=(a,b)
    print(f'  {n} ELECCIÓN (validación cruzada <2018)',inf(a.u),f'| total {a.u.sum():+.1f} u'); print('      DESPUÉS',inf(b.u),f'total {b.u.sum():+.1f} u | 18-21',inf(b.u[b.fecha<c3]),'| 21-26',inf(b.u[b.fecha>=c3]))
    print('      línea +4: acierta',f'{100*(b.pts<b.to+4).sum()/(b.pts!=b.to+4).sum():.1f}% | por temporada',' '.join(f'{s}:{100*g.u.mean():+.0f}%({len(g)})' for s,g in b.groupby('temp')))
print('3) Qué cambia respecto a la activa')
for n in 'BC':
    for i,per in((0,'antes'),(1,'después')):
        x,y=SEL['A'][i],SEL[n][i]; print('  ',n,per,'comunes',inf(x.u[x.id.isin(y.id)]),'| añade',inf(y.u[~y.id.isin(x.id)]),'| quita',inf(x.u[~x.id.isin(y.id)]))
