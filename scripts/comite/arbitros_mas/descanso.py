# Uso: descanso.py <espn> <ncaab.pkl> <papel> <dir sbr xlsx>
import sys,os,glob,re
a=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','ncaab_arbitros'); __file__=a+'/afinado.py'; src=open(a+'/afinado.py').read().split('def fit(')[0]
exec(compile(src,'af','exec'))
import pickle
PC='/tmp/claude-0/s/121186258727/scratchpad/sbr2h.pkl'
def n(x):
    s=str(x).strip().lower().replace('½','.5')
    if s in('pk','p'): return 0.
    try: return float(s)
    except Exception: return np.nan
def lee(f):
    y=int(re.search(r'(\d{4})-',os.path.basename(f)).group(1)); d=pd.read_excel(f); v=d.iloc[0::2].reset_index(drop=True); h=d.iloc[1::2].reset_index(drop=True); k=min(len(v),len(h)); v,h=v[:k],h[:k]; md=pd.to_numeric(v['Date'],errors='coerce')
    o=pd.DataFrame(dict(md=md,vt=v['Team'],ht=h['Team'],v1=v['1st'].map(n),h1=h['1st'].map(n),vf=v['Final'].map(n),hf=h['Final'].map(n),a=v['2H'].map(n),b=h['2H'].map(n))); o['fecha']=[pd.Timestamp(y if m>=800 else y+1,int(m)//100,int(m)%100) if m==m and 1<=int(m)%100<=31 and 1<=int(m)//100<=12 and not(int(m)==229 and (y+1)%4) else pd.NaT for m in md]; o['l2']=o[['a','b']].max(axis=1); return o
if os.path.exists(PC): S2=pd.read_pickle(PC)
else:
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(4) as ex: S2=pd.concat(ex.map(lee,sorted(glob.glob(sys.argv[4]+'/ncaa-basketball-*.xlsx')))); S2.to_pickle(PC)
S2=S2[S2.l2.between(40,110)&S2.fecha.notna()]
# unión por fecha y marcador final (único en el día)
V['k']=list(zip(V.fecha.dt.strftime('%Y%m%d'),V.ph.astype(int),V.pa.astype(int))); S2['k']=list(zip(S2.fecha.dt.strftime('%Y%m%d'),S2.hf.fillna(-1).astype(int),S2.vf.fillna(-1).astype(int)))
V=V[~V.k.duplicated(keep=False)].merge(S2[~S2.k.duplicated(keep=False)][['k','h1','v1','l2']],on='k'); V['p1']=V.h1+V.v1; V['p2']=V.pts-V.p1; V=V[(V.p2>20)&(V.p1>20)]
V['z']=V.p2-V.l2; V['d1']=V.p1-V.to/2; V['u']=np.where(V.z<0,1/1.1,np.where(V.z>0,-1,0)); V['o']=np.where(V.z>0,1/1.1,np.where(V.z<0,-1,0)); print('partidos con línea al descanso',len(V),'media 2.ª − línea',round(V.z.mean(),2))
F=['r_fta_rec','r_fou_rec','r_fta_car','r_fou_car','e_r_fta','e_r_fou','l2','d1','abs_sp']
def fit(a,l=200.):
    X=a[F].values; mu,sd=X.mean(0),X.std(0); X=(X-mu)/sd; y=a.z.clip(-30,30).values; b=np.linalg.solve(X.T@X+l*np.eye(len(F)),X.T@(y-y.mean())); return lambda q:y.mean()+((q[F].values-mu)/sd)@b,b
def inf(x,c='u'):
    u=x[c].values; return f'n {len(u):5d} acierta {100*(u>0).sum()/max((u!=0).sum(),1):.1f}% ROI {100*u.mean():+.1f}% z {u.mean()/(u.std(ddof=1)/len(u)**.5):.2f}' if len(u)>5 else 'n<6'
A=V[V.temp<=2014].copy(); L=V[(V.temp>2014)&(V.fecha<'2018-12-16')].copy(); B=V[V.fecha>='2018-12-16'].copy(); print(V.groupby('temp').size().to_dict()); f,b=fit(A); print(dict(zip(F,b.round(2))))
A['p']=np.nan
for t in A.temp.unique(): m=A.temp==t; g,_=fit(A[~m]); A.loc[m,'p']=g(A[m])
L['p']=f(L); B['p']=f(B)
for lado,c in(('Menos','u'),('Más','o')):
    R={}
    for q in(.05,.10):
        um=A.p.quantile(q if c=='u' else 1-q); s=lambda x:x[x.p<=um] if c=='u' else x[x.p>=um]; R[q]=(s(L)[c].mean(),um); print(lado,q,'umbral',round(um,2),'| entreno VC',inf(s(A),c),'| elegir',inf(s(L),c))
    q=max(R,key=lambda k:R[k][0]); um=R[q][1]; P=B[B.p<=um] if c=='u' else B[B.p>=um]; print('  >>> EXAMEN',lado,q,inf(P,c),' '.join(f'{t}:{100*g[c].mean():+.0f}%({len(g)})' for t,g in P.groupby('temp')))
