"""Modelo 2: quién entra por quién. Uso: python3 -W ignore modelo2.py <dk.jsonl.gz> <hist.jsonl.gz>"""
import os,sys
D=os.path.dirname(os.path.abspath(__file__)); src=open(D+'/modelo.py').read()
# estado extra: ritmo de cada jugador (titular o suplente) y entradas recientes de cada equipo
src=src.replace("for f,ev,J,cam in M:\n    if not cam: continue\n","hu=defaultdict(lambda:[0.,np.zeros(11)]); ent=defaultdict(list); G={}\nfor f,ev,J,cam in M:\n    if not cam: continue\n    previo(f,ev,J,cam)\n",1)
def previo(f,ev,J,cam):
    med=tot[1]/tot[0]; tid={x[2]:x[3] for x in J.values()}; tit={i for i,x in J.items() if x[4]==1}
    for i,x in J.items():
        if x[4]!=1: continue
        p=P9(x[5]); o=riv[tid.get('away' if x[2]=='home' else 'home')]; ro=(o[1]+med*8)/o[0]/np.maximum(med,1e-6) if o[0]>8 else np.ones(11); sb=hs[p][1]/hs[p][0]; num=sb*2; den=2.; n=0; mi=.25*2
        for q in ent[x[3]][-8:]:
            for (sale,ps,entra,m) in q:
                w=3. if sale==i else 1. if ps==p else 0.
                if w and entra not in tit: h=hu[entra]; r=(h[1]+sb*4)/(h[0]+4); num=num+w*r; den+=w; n+=1; mi+=w*m
        G[ev,i]=(num/den*ro,mi/den,n)
    por=defaultdict(list)
    for b,(a,m) in cam.items():
        pass
    for a,(b,m) in cam.items():   # cam: sale -> (entra, minuto)
        if a in J: por[J[a][3]].append((a,P9(J[a][5]),b,1-m/95))
    for t in set(tid.values()): ent[t].append(por[t])
    for i,x in J.items():
        v=np.array([g(x,c) if c in CS else 0 for c in range(11)],float); m=(cam[i][1] if i in cam else 95)/95 if x[4]==1 else next((1-mm/95 for a,(b,mm) in cam.items() if b==i),.2); hu[i][0]+=m; hu[i][1]+=v
exec(src.split("if len(sys.argv)>3: R=R[")[0]); R=R[R.cual=='current'].drop_duplicates(['ev','a','mk','t']).copy(); R['per']=np.where(R.f<'2026-10-01','E',np.where(R.f<'2026-11-15','L','C')); CO={v[0]:v[1] for v in MK.values()}
R['ls2']=[G[e,a][0][CO[m]]*r for e,a,m,r in zip(R.ev,R.a,R.mk,R.resto)]; R['nid']=[G[e,a][2] for e,a in zip(R.ev,R.a)]; R['msal']=[G[e,a][1] for e,a in zip(R.ev,R.a)]
print('cuotas',len(R),'partidos',R.ev.nunique(),R.per.value_counts().to_dict()); from sklearn.metrics import roc_auc_score as auc; tod=[]
if len(sys.argv)>3: R=R[R.mk.isin(sys.argv[3].split(','))]
for mk,d in R.groupby('mk'):
    d=d.copy(); E=(d.per=='E').values
    if E.sum()<300: continue
    X1=np.column_stack([lg(1/d.o),lg(1-poisson.cdf(d.t-1,d.ls)),d.t==1]); m1=LogisticRegression(C=1,max_iter=800).fit(X1[E],d.solo[E]); p0=m1.predict_proba(X1)[:,1]
    y2=(d.A&~d.solo).values; no=~d.solo.values.astype(bool); q=lambda v:np.log(np.clip(1-poisson.cdf(d.t-1,v),1e-4,1)); X2=np.column_stack([q(d.ls2),q(d.lsub),np.log(d.resto+.02),lg(1/d.o),d.t==1]); m2=LogisticRegression(C=1,max_iter=800).fit(X2[E&no],y2[E&no]); p2=m2.predict_proba(X2)[:,1]
    d['pf']=1-(1-p0)*(1-p2); d['v']=d.pf*d.o; d['p2']=p2; C=(d.per=='C').values; tod.append(d)
    print(f"{mk}: AUC del suplente a ciegas {auc(y2[C&no],p2[C&no]):.3f} (solo puesto {auc(y2[C&no],d.lsub[C&no]):.3f}) pesos",m2.coef_[0].round(2),'| suplente previsto→real',' '.join(f'{a:.1%}→{b:.1%}' for a,b in pd.DataFrame(dict(p=p2[C&no],y=y2[C&no])).assign(q=lambda z:pd.qcut(z.p,5,duplicates='drop')).groupby('q',observed=True).agg(a=('p','mean'),b=('y','mean')).values)); best=None
    for u in(1.,1.05,1.1):
        rr=[roi(d[(d.per==p)&(d.v>=u)],'A') for p in 'ELC']; print('   ≥',u,' | '.join(x if isinstance(x,str) else x[0] for x in rr),'| sin Sustituto+ (todo)',(roi(d[d.v>=u],'solo') if (d.v>=u).any() else ['n 0'])[0])
T=pd.concat(tod); print('TODOS JUNTOS')
for u in(1.,1.05,1.1): print('   ≥',u,' | '.join((roi(T[(T.per==p)&(T.v>=u)],'A') if ((T.per==p)&(T.v>=u)).any() else ['n 0'])[0] for p in 'ELC'))
T.to_pickle(sys.argv[2]+'.m2.pkl')
