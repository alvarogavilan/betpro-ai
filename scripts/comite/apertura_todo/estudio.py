"""Uso: estudio.py <liga> <dir sbr> <mapa/base.pkl>  (liga: nba nhl nfl ncaab). Protocolo en PROTOCOLO.md. Guarda <dir sbr>/sel_<liga>.pkl"""
import sys,os,warnings,collections,numpy as np,pandas as pd
warnings.filterwarnings('ignore'); A=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,A+'/../sobrerreaccion'); import datos as SB
LI,DS,BA=sys.argv[1:4]; P4=['1st','2nd','3rd','4th']; H=DS+'/html/sbr_html'
D={'nba':lambda:SB.sbr_spread(H,'nba',P4),'nfl':lambda:SB.sbr_spread(H,'nfl',P4),'nhl':lambda:SB.sbr_nhl(H),'ncaab':lambda:SB.sbr_ncaab(DS+'/xlsx/sbr')}[LI]()
D=D[~D.ses.str.contains('preseason')].reset_index(drop=True)
for c in('sp_o','sp_c'):
    if c not in D: D[c]=np.nan
D['qo']=D['qu']=1.909
if 'q_o' in D and LI=='nhl':
    dec=lambda a:np.where(a<0,1+100/a.abs(),1+a/100); D['cqo'],D['cqu']=dec(D.q_o),dec(D.q_u)
B=pd.read_pickle(BA); B=B[(B.liga==LI)&B.ph.notna()]; t=pd.to_datetime(B.t,utc=True).dt.tz_convert('America/New_York'); E=pd.DataFrame(dict(id=B.id.astype(str),t0=pd.to_datetime(B.t,utc=True),fecha=pd.to_datetime(t.dt.date),loc=B.h.astype(str),vis=B.a.astype(str),pl=B.ph,pv=B.pa,neutral=B.neu.fillna(False).astype(bool),to_o=B.toap,to_c=B['to'],sp_c=B.sp,sp_o=np.nan,qo=B.qo.clip(1.6,2.4).fillna(1.909),qu=B.qu.clip(1.6,2.4).fillna(1.909)))
E=E[E.fecha>='2021-08-01'].sort_values('fecha').reset_index(drop=True); E['temp']=E.fecha.dt.year-(E.fecha.dt.month<8); s=np.corrcoef(E.sp_c.fillna(0),(E.pl-E.pv))[0,1]; E['sp_c']*=-np.sign(s)
rg=dict(nba=(150,280),nhl=(4,9),nfl=(28,65),ncaab=(100,190))[LI]
for X in(D,E):
    for c in('to_o','to_c'): X.loc[~X[c].between(*rg),c]=np.nan
def rasgos(X):
    n=len(X); F={k:np.full(n,np.nan) for k in('t1','t2','t3','t4','t5','t6','t7','t8','s1','s2','s3','s4','s5')}; X['pt']=X.pl+X.pv; X['mg']=X.pl-X.pv
    d=X.fecha.values.astype('datetime64[D]').astype(int); lo,vi=X['loc'].values,X.vis.values; to,tc,so,sc,pt,mg,ne,te=[X[c].values for c in('to_o','to_c','sp_o','sp_c','pt','mg','neutral','temp')]
    m=np.nanmean(tc[:300]); u=collections.defaultdict(float); r=collections.defaultdict(float); h=0.; nu=collections.Counter(); hi=collections.defaultdict(lambda:collections.deque(maxlen=5)); cr={}; lig=collections.deque(); ta=None; i=0
    while i<n:
        j=i
        while j<n and d[j]==d[i]: j+=1
        if te[i]!=ta:
            ta=te[i]
            for k in u: u[k]*=.7
            for k in r: r[k]*=.7
            nu.clear(); lig.clear()
        while lig and lig[0][0]<d[i]-14: lig.popleft()
        R=[x[1] for x in lig if x[1]==x[1]]; V=[x[2] for x in lig if x[0]>=d[i]-7 and x[2]==x[2]]; rl=np.mean(R) if len(R)>25 else np.nan; vl=np.mean(V) if len(V)>12 else np.nan; L=[]
        for g in range(i,j):
            a,b=lo[g],vi[g]
            if min(nu[a],nu[b])>=3: F['t1'][g]=m+u[a]+u[b]-to[g]; F['s1'][g]=(h*(not ne[g])+r[a]-r[b])+so[g]
            ha,hb=hi[a],hi[b]
            if len(ha)>=3 and len(hb)>=3:
                me=lambda q,c:np.nanmean([x[c] for x in q]); F['t2'][g]=me(ha,1)+me(hb,1); F['t7'][g]=me(ha,2)+me(hb,2); F['s2'][g]=me(ha,3)-me(hb,3); F['s4'][g]=me(ha,4)-me(hb,4); F['s3'][g]=ha[-1][3]-hb[-1][3]
            ja,jb=(bool(q) and q[-1][0]==d[g]-1 for q in(ha,hb)); F['t8'][g]=ja+jb; F['s5'][g]=int(ja)-int(jb)
            c=cr.get(tuple(sorted((a,b))))
            if c and d[g]-c[0]<150: F['t3'][g]=c[1]-to[g]; F['t4'][g]=c[2]
            F['t5'][g]=rl; F['t6'][g]=vl
        for g in range(i,j):
            a,b=lo[g],vi[g]; res=pt[g]-tc[g]; mv=tc[g]-to[g]; ats=mg[g]+sc[g]; ms=-(sc[g]-so[g])
            if tc[g]==tc[g]:
                e=tc[g]-m-u[a]-u[b]; u[a]+=.2*e; u[b]+=.2*e; m+=.01*e
            if sc[g]==sc[g]:
                e=-sc[g]-(h*(not ne[g])+r[a]-r[b]); r[a]+=.2*e; r[b]-=.2*e; h+=.005*e*(not ne[g])
            nu[a]+=1; nu[b]+=1; lig.append((d[g],res,mv)); hi[a].append((d[g],res,mv,ats,ms)); hi[b].append((d[g],res,mv,-ats,-ms)); cr[tuple(sorted((a,b)))]=(d[g],tc[g],res)
        i=j
    for k in F: X[k]=F[k]
rasgos(D); rasgos(E)
ts=np.sort(D.temp.unique()); c1,c2=ts[int(len(ts)*.5)-1],ts[int(len(ts)*.75)-1]; D['f']=np.where(D.temp<=c1,1,np.where(D.temp<=c2,2,3)); E['f']=4; print('####',LI,'SBR',len(D),'ENTRENO ≤',c1,'ELEGIR ≤',c2,'· ESPN',len(E),'con salida',E.to_o.notna().sum())
def inf(u): u=np.asarray(u,float); u=u[~np.isnan(u)]; return (len(u),100*u.mean(),u.mean()/(u.std()/len(u)**.5)) if len(u)>25 else (len(u),0.,0.)
fm=lambda t:'%5d %+6.1f%% z%+5.2f'%t
def pago(X,lado,l,med=0.):   # lado +1 Más/local, −1 Menos/visitante ; med: media peor
    if lado[0]=='t': y=X.pt-X[l]; q=X.qo if lado=='t+' else X.qu; q=q if l=='to_o' or 'cqo' not in X else (X.cqo if lado=='t+' else X.cqu).clip(1.6,2.4).fillna(1.909); sg=1 if lado=='t+' else -1
    else: y=X.mg+X[l]; q=1.909; sg=X.sg
    v=sg*y-med; return np.where(v.isna(),np.nan,np.where(v>0,q-1,np.where(v<0,-1.,0)))
SEL=[]
def modelo(tipo,cols,lo,lc,res):
    Z0=D[D.f==1][cols]; mu,sd=Z0.mean(),Z0.std().replace(0,1); T=D[(D.f==1)&D[lo].notna()&D[lc].notna()]; z=lambda X:np.c_[((X[cols]-mu)/sd).clip(-4,4).fillna(0).values,np.ones(len(X))]; sg=1 if tipo=='t' else -1
    for nom,y in (('A',sg*(T[lc]-T[lo])),('B',res(T))):
        c=y.std()*4; w=np.linalg.solve(z(T).T@z(T)+100*np.eye(len(cols)+1),z(T).T@y.clip(-c,c)); print(tipo,nom,'coef',dict(zip(cols+['1'],np.round(w,3))),'corr con el movimiento',{f:round(pd.Series(z(X)@w).corr(pd.Series((sg*(X[lc]-X[lo])).values)),3) for f,X in list(D.groupby('f'))+[(4,E)] if X[lo].notna().sum()>50})
        for X in(D,E): X['p']=z(X)@w; X['sg']=np.where(X.p>=0,1,-1); X.loc[X[lo].isna()|X[cols[0]].isna(),'p']=np.nan
        for pc in(.05,.1):
            for lado in(('t+','t-') if tipo=='t' else ('h',)):
                q=D[D.f==1].p; k=q.quantile(1-pc) if lado=='t+' else q.quantile(pc) if lado=='t-' else q.abs().quantile(1-pc); m=lambda X:(X.p>=k) if lado=='t+' else (X.p<=k) if lado=='t-' else (X.p.abs()>=k)
                r=[inf(pago(D[m(D)&(D.f==f)],lado,lo)) for f in(1,2,3)]; ok=r[0][1]>0 and r[0][2]>=1 and r[1][1]>0
                x=E[m(E)]; fu=inf(pago(x,lado,lo)) if tipo=='t' else (0,0.,0.); cz=[inf(pago(D[m(D)&(D.f==f)],lado,lc)) for f in(1,2,3)]+([inf(pago(x,lado,lc))] if tipo=='t' else [])
                print(f'{LI} {tipo}{nom} {pc:.2f} {lado:2s}',' | '.join(fm(v) for v in r[:2]),('| CIEGO '+fm(r[2])+' FUERA '+fm(fu)+' media peor '+fm(inf(pago(D[m(D)&(D.f==3)],lado,lo,.5)))) if ok else '','   CIERRE',' '.join('%+5.1f(%+.1f)'%v[1:] for v in cz[:4 if ok else 2]))
                if ok: SEL.append(dict(v=f'{tipo}{nom}{pc}{lado}',D=D[m(D)][['fecha','loc','vis','f','to_o','to_c','sp_o','sp_c','pt','mg','sg','p']],E=x[['id','t0','fecha','loc','vis','to_o','to_c','pt','p','qo','qu']]))
modelo('t',['t%d'%k for k in range(1,9)],'to_o','to_c',lambda T:T.pt-T.to_o)
if D.sp_o.notna().sum()>1000: modelo('s',['s%d'%k for k in range(1,6)],'sp_o','sp_c',lambda T:T.mg+T.sp_o)
pd.to_pickle(SEL,DS+f'/sel_{LI}.pkl'); E.to_pickle(DS+f'/todo_{LI}.pkl')
