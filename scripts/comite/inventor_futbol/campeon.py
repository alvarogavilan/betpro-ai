"""Examen de P13 (campeón recién coronado). Uso: python3 -I campeon.py <dir trabajo> <fd_europa parquet>"""
import sys,numpy as np,pandas as pd
W,PQ=sys.argv[1:3]
G=pd.read_pickle(W+'/B2.pkl').drop(columns=['BbAHh','BbAvAHH','BbAvAHA'])
F=pd.read_parquet(PQ); F=F.rename(columns={'Div':'div','HomeTeam':'h','AwayTeam':'a'}); F['fecha']=pd.to_datetime(F.Date).dt.normalize()
cc=[c for c in('BbAHh','BbAvAHH','BbAvAHA','AHh','B365AHH','B365AHA') if c in F]; F=F[['div','fecha','h','a']+cc].drop_duplicates(['div','fecha','h','a'])
G['fecha']=pd.to_datetime(G.fecha); G=G.merge(F,on=['div','fecha','h','a'],how='left')
AUTO={'E1':2,'E2':2,'E3':3,'SP2':2,'D2':2,'I2':2,'F2':2,'EC':1}
R_={'E0':3,'E1':3,'E2':4,'E3':2,'EC':4,'SC1':1,'SC2':1,'SC3':1,'SP1':3,'SP2':4,'D1':3,'D2':3,'I1':3,'I2':4,'F1':3,'F2':3,'N1':3,'P1':3,'T1':3}
EX={'X_BRA','X_CHN','X_IRL','X_JPN','X_NOR','X_SWE','X_RUS'}
S=[]
for (dv,s),t in G[G['div'].isin(set(R_)|EX)].groupby(['div','temp']):
    if dv=='X_JPN' and str(s)[:4]<'2017' or str(s)=='2026-2027': continue
    tot=pd.concat([t.h,t.a]).value_counts().to_dict(); eq=list(tot); N=len(eq); pt=dict.fromkeys(eq,0); ju=dict.fromkeys(eq,0); camp=None; asc={}; des={}; k=0
    if len(t)<N*(N-1)*.95 or min(tot.values())<max(tot.values())-1 and dv in EX: continue
    for d,x in t.groupby('fecha'):
        for i,h,a in zip(x.index,x.h,x.a):
            for l,q in((1,h),(-1,a)):
                if q==camp: k+=1; S.append(('campeon',i,l,k))
                elif q in asc: asc[q]+=1; S.append(('ascenso',i,l,asc[q]))
                elif q in des: des[q]+=1; S.append(('descenso',i,l,des[q]))
                elif camp is None and tot[q]-ju[q]<=3:
                    o=sorted(eq,key=lambda w:-pt[w])
                    if o[0]==q and pt[q]>pt[o[1]]: S.append(('lider sin titulo',i,l,1))
        for h,a,b,c in zip(x.h,x.a,x.gh,x.ga):
            pt[h]+=3 if b>c else b==c; pt[a]+=3 if c>b else b==c; ju[h]+=1; ju[a]+=1
        mx={q:pt[q]+3*(tot[q]-ju[q]) for q in eq}; o=sorted(eq,key=lambda q:-pt[q])
        if camp is None and pt[o[0]]>max(mx[q] for q in o[1:]): camp=o[0]
        if dv in AUTO:
            for q in o[:AUTO[dv]]:
                if q!=camp and q not in asc and sum(mx[w]>=pt[q] for w in eq if w!=q)<AUTO[dv]: asc[q]=0
        if dv in R_:
            for q in o[-R_[dv]:]:
                if q not in des and sum(pt[w]>mx[q] for w in eq)>=N-R_[dv]: des[q]=0
S=pd.DataFrame(S,columns='k i l n'.split()).join(G,on='i')
def ah(l,m,o):
    h=lambda x:np.where(m+x>0,o-1,np.where(m+x==0,0.,-1.)); q=np.isclose((l*4)%2,1); r=np.where(q,(h(l-.25)+h(l+.25))/2,h(l)); return np.where(np.isnan(l)|np.isnan(o),np.nan,r)
mg=(S.gh-S.ga).values.astype(float); c=-S.l.values                               # apostamos contra el marcado
real=(S.oL.notna()&S.oV.notna()&S.lnC.notna()).values; lh=np.where(real,S.lnC,S.BbAHh).astype(float); o=np.where(c>0,np.where(real,S.oL,S.BbAvAHH),np.where(real,S.oV,S.BbAvAHA)).astype(float)
S['p'],S['o'],S['real'],S['ls']=ah(lh*c,mg*c,o),o,real,lh*c; S['p3']=ah(lh*c,mg*c,o*.97)
ot=np.where(c>0,S.B365AHH,S.B365AHA).astype(float); S['pt']=ah(S.AHh.values.astype(float)*c,mg*c,ot)
d=S.oD.fillna(S.sD); r=pd.Series(np.where(c>0,S.oH.fillna(S.sH),S.oA.fillna(S.sA)),S.index); dob=1/(1/d+1/r); S['po']=dob; S['pd']=np.where(dob.isna(),np.nan,np.where(mg*c>=0,dob-1,-1.)); S['ef']=S.rM*S.l
z=lambda x:np.nan if len(x)<5 or x.std()==0 else x.mean()/x.std(ddof=1)*len(x)**.5
def f(n,x,k='p'):
    x=x[x[k].notna()]; e=x.ef.dropna(); print(f'{n:52} n {len(x):4} ROI {100*x[k].mean():+6.1f} % z {z(x[k]):+5.2f} | gana {100*(x[k]>0).mean():.0f} % nula {100*(x[k]==0).mean():.0f} % | margen frente al modelo {e.mean():+.2f} (z {z(e):+.2f}) | cuota real {100*x.real.mean():.0f} %')
E=S[~S['div'].str.startswith('X_')]; A=E[(E.k=='campeon')&(E.n==1)]; Y=lambda x,a,b:x[(x.fecha>=a)&(x.fecha<=b)]
f('ENTRENO 2012-18',Y(A,'2012-07-01','2018-06-30')); f('ELEGIR 2018-22',Y(A,'2018-07-01','2022-06-30'))
CI=Y(A,'2022-07-01','2026-12-31'); f('C1 CIEGO 2022-26',CI); f('C2 2005-12 (media)',Y(A,'2005-07-01','2012-06-30'))
X=S[(S['div'].isin(EX))&(S.k=='campeon')]; f('C3 ligas extra 1X2: empate o rival, 1.er partido',X[X.n==1],'pd'); f('   todos los que le quedan',X,'pd')
f('Europa 1X2: empate o rival, 1.er partido, 2012-26',Y(A,'2012-07-01','2026-12-31'),'pd')
B=Y(A,'2012-07-01','2026-12-31'); f('TODO 2012-26',B); f('  solo cuota real (2019-26)',B[B.real]); f('  todo 2005-26',A); f('  cuota 3 % peor, 2012-26',B,'p3'); f('  cuota temprana Bet365 2019-26',B,'pt'); q=B[B.p.notna()].sort_values('p'); f('  sin los 3 mejores',q.iloc[:-3])
f('  1.ª división',B[B['div'].isin(['E0','SP1','D1','I1','F1','N1','P1','T1'])]); f('  inferiores',B[~B['div'].isin(['E0','SP1','D1','I1','F1','N1','P1','T1'])]); f('  campeón favorito por ≥ 1',B[B.ls>=1]); f('  campeón en casa',B[B.l==1]); f('  campeón fuera',B[B.l==-1])
T=Y(E[E.k=='campeon'],'2012-07-01','2026-12-31'); f('todos los que le quedan',T); f('  2.º partido',T[T.n==2]); f('  3.º o más',T[T.n>=3])
for k in('lider sin titulo','ascenso','descenso'):
    x=Y(E[E.k==k],'2012-07-01','2026-12-31'); f(k,x if k[0]=='l' else x[x.n==1])
print(B[B.p.notna()].groupby('temp').p.agg(['size','sum','mean']).round(2).to_string()); u=Y(A,'2026-01-01','2026-12-31'); u=u[u.p.notna()]; print('2026: n',len(u),'aciertos',(u.p>0).sum(),'€',round(50*u.p.sum())); print(u[['div','fecha','h','a','gh','ga','l','ls','o','p']].to_string())
