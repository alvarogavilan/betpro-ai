# Uso: handicap.py <espn> <ncaab.pkl> <papel>
import sys,os
a=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','ncaab_arbitros'); src=open(a+'/afinado.py').read().split('# tendencia de cada equipo')[0].replace("aqui=os.path.dirname(os.path.abspath(__file__))","aqui=a"); exec(compile(src,'af','exec'))
# TL propios y faltas propias de cada equipo en sus partidos anteriores de la temporada
R2=[]
for f in sorted(glob.glob(ESP+'/nbaest__espn_ncaab_*.jsonl.gz')):
    for l in gzip.open(f,'rt'):
        r=json.loads(l); b=r.get('box') or {}; h,v=b.get('home') or {},b.get('away') or {}; R2.append((str(r['id']),par(h.get('freeThrowsMade-freeThrowsAttempted')),par(v.get('freeThrowsMade-freeThrowsAttempted')),num(h.get('fouls')),num(v.get('fouls'))))
D=D.merge(pd.DataFrame(R2,columns=['id','fh','fv','ph_f','pv_f']).drop_duplicates('id'),on='id',how='left')
L=pd.concat([D[['fecha','temp','id','h','fh','ph_f']].set_axis(['fecha','temp','id','e','ft','fo'],axis=1).assign(s='h'),D[['fecha','temp','id','a','fv','pv_f']].set_axis(['fecha','temp','id','e','ft','fo'],axis=1).assign(s='a')]).sort_values(['fecha','id'])
for m,md in(('ft',19.),('fo',18.)):
    x=(L[m].where(L[m]>0)-md); L['S']=x.fillna(0); L['N']=x.notna().astype(float); g=L.groupby(['temp','e']); L['t_'+m]=(g.S.cumsum()-L.S)/(g.N.cumsum()-L.N+6)
for s in 'ha': D=D.join(L[L.s==s].set_index('id')[['t_ft','t_fo']].add_suffix('_'+s),on='id')
D['tr_ft']=T.r_fta_rec.values; D['tr_fo']=T.r_fou_rec.values
V=D[ok&D.sp.notna()&D.sp.between(-45,45)&(D.pts>=70)&D.tr_ft.notna()].copy(); V['z']=V.ph-V.pa+V.sp; print('media margen+hándicap (≈0)',round(V.z.mean(),2),len(V))
V['dft']=V.t_ft_h-V.t_ft_a; V['dfo']=V.t_fo_a-V.t_fo_h; V['x1']=V.tr_ft*V.dft; V['x2']=V.tr_fo*V.dfo; F=['x1','x2','dft','dfo','sp']
V['l']=np.where(V.z>0,1/1.1,np.where(V.z<0,-1,0)); V['v']=np.where(V.z<0,1/1.1,np.where(V.z>0,-1,0))
def fit(q,l=200.):
    X=q[F].values; mu,sd=X.mean(0),X.std(0); X=(X-mu)/sd; y=q.z.clip(-35,35).values; b=np.linalg.solve(X.T@X+l*np.eye(len(F)),X.T@(y-y.mean())); return lambda w:y.mean()+((w[F].values-mu)/sd)@b,b
def inf(x): u=x.b; return f'n {len(u)} acierta {100*(u>0).sum()/(u!=0).sum():.1f}% ROI {100*u.mean():+.1f}% z {u.mean()/(u.std()/len(u)**.5):.2f}'
c2,c3=pd.Timestamp('2018-12-16'),pd.Timestamp('2021-08-01'); A=V[V.fecha<c2].copy(); B=V[V.fecha>=c2].copy(); A['p']=np.nan
for t in A.temp.unique(): m=A.temp==t; f,_=fit(A[~m]); A.loc[m,'p']=f(A[m])
def sel(x,lo,hi): y=x[(x.p<=lo)|(x.p>=hi)].copy(); y['b']=np.where(y.p>=hi,y.l,y.v); return y
R={}
for q in(.05,.10): lo,hi=A.p.quantile(q/2),A.p.quantile(1-q/2); y=sel(A,lo,hi); R[q]=(y.b.mean(),lo,hi); print('VC',q,inf(y))
q=max(R,key=lambda k:R[k][0]); f,b=fit(A); print(dict(zip(F,b.round(2)))); B['p']=f(B); y=sel(B,*R[q][1:]); print('EXAMEN',q,inf(y),'| 18-21',inf(y[y.fecha<c3]),'| 21-26',inf(y[y.fecha>=c3]))
