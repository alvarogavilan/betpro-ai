import sys,os,json; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from base import S; from comun import *
J=json.load(open(S+'cortes.json')); B=pd.read_pickle(S+'casas.pkl'); D=pd.read_pickle(S+'kal.pkl'); al,co=J['alto'],J['corte']; MIN={0:1.86,2:1.63,4:1.49}
print('=== PRECIO del «Más» en Kalshi al descanso (compra + comisión), línea justa −k'); C={}
sd=(D.trio>=al)&(D.pm>=co)
for k in(0,2,4):
    c=D[f'c{k}'].dropna(); s=D[f'c{k}'][sd].dropna(); C[k]=1/c.mean(); b=D[f'b{k}'].dropna(); print(f'−{k}: todos n {len(c)} cuota media {1/c.mean():.3f} (mediana {1/c.median():.3f}) | señales n {len(s)} {1/s.mean():.3f} | acierto de todos a ciegas {100*(D.tot>D.ml-k)[c.index].mean():.1f}% ROI {100*((D.tot>D.ml-k)[c.index]/c-1).mean():+.1f}% | con la línea exacta del aviso {1/b.mean():.3f}, llega a la mínima {MIN[k]} en {100*(1/b>=MIN[k]).mean():.0f}%')
b=B[(B.trio>=al)&(B.pm>=co)].copy(); b['tot']=b.z+b.p1+b.l2; b['ml']=b.p1+b.l2; d=D[sd].copy(); d['ml']=d.ml.astype(float)
for k in(0,2,4): b[f'c{k}']=1/C[k]
d['completo']=d[['c0','c2','c4']].notna().all(axis=1); print('señales Kalshi',len(d),'con precio en los tres escalones',d.completo.sum(),'| con compra ejecutable del estudio',d.ugan.notna().sum())
k0=d[d.ugan.notna()]; print('referencia Kalshi (mercado más cercano, horquilla ≤5):',f'n {len(k0)} ROI {100*k0.ugan.mean():+.1f}%')
X=pd.concat([b,d[d.completo]]).copy(); X['s']=X.sp.abs(); X['mes']=pd.to_datetime(X.fecha).dt.month; X['dia']=pd.to_datetime(X.fecha); X=X.sort_values(['dia','id']); X['f']=np.where(X.muestra=='casas 2010-17',1,2); X.to_pickle(S+'X.pkl')
W=lambda x,k:(x.tot>x.ml-k,(x.tot-(x.ml-k)).abs()>1e-9); q=lambda x,k:1/x[f'c{k}']
EP=[('conjunto',lambda x:x.f>0),('antigua',lambda x:x.f==1),('reciente',lambda x:x.f==2),('·casas18-20',lambda x:x.muestra=='casas 2018-20'),('·Kalshi25-26',lambda x:x.muestra=='Kalshi 2025-26')]
print('=== GRUPOS  precio real (Kalshi: el del partido; casas: media)   −0 | −2 | −4')
for g,h in [('TODO',lambda x:x.tot>0)]+GR:
    for e,ef in EP: x=X[h(X)&ef(X)]; print(f'{g if e=="conjunto" else "":14s} {e:12s} | {m(*W(x,0),q(x,0))} | {m(*W(x,2),q(x,2))} | {m(*W(x,4),q(x,4))}')
print('=== casas a 1,909 en la línea'); 
for e,ef in EP[1:4:2]: x=X[ef(X)&(X.muestra!='Kalshi 2025-26')]; print(e,m(*W(x,0),1/1.1+1))
print('=== TEMPORADAS −0 | −4'); 
for t,x in X.groupby(X.temp.astype(str)): print(t,'|',m(*W(x,0),q(x,0)),'|',m(*W(x,4),q(x,4)))
print('=== ESCALÓN'); base=np.ceil(X.ml-.5)+.5
for e,ef in EP:
    i=ef(X); x=X[i]
    for k in(0,2,4): w,n=W(x,k); print(f'{e:12s} −{k} real {1/x[f"c{k}"].mean():.2f} acierta {100*w.sum()/n.sum():.1f}% {ficha(pago(w,n,q(x,k)),x.dia)}')
    for k in(0,2,4): w=x.tot>base[i]-k; print(f'{e:12s} −{k} MÍN  {MIN[k]:.2f} acierta {100*w.mean():.1f}% {ficha(pago(w,w|True,MIN[k]),x.dia)}')
print('=== EXTRAPOLACIÓN del modelo de ritmo (rango 1-99 % de los partidos del ajuste)')
pt=pd.concat([pd.read_pickle(S+'topado_casas.pkl').assign(k=0),pd.read_pickle(S+'topado_kal.pkl').assign(k=1)]); X['k']=(X.muestra=='Kalshi 2025-26').astype(int); X=X.merge(pt,on=['id','k'],how='left')
for e,ef in EP[1:2]+EP[3:]:
    x=X[ef(X)]; R=J['todo_f1'] if 'Kalshi' in e else J['aj_f1']; fu={v:((x[v]<l)|(x[v]>h)).mean() for v,(l,h) in R.items()}; print(e,'fuera de rango:',' '.join(f'{v}:{100*z:.0f}%' for v,z in fu.items()))
    s=x.pt<co; print('   entran SOLO por salirse',m(*W(x[s],0),q(x[s],0)),'| −4',m(*W(x[s],4),q(x[s],4)),'\n   con tope siguen entrando',m(*W(x[~s],0),q(x[~s],0)),'| −4',m(*W(x[~s],4),q(x[~s],4)))
print('=== EXTRAPOLACIÓN del trío (coef.json; ajuste <16/12/2018)')
T=pd.read_pickle(S+'trio.pkl'); c=json.load(open('/home/user/betpro-ai/scripts/comite/ncaab_arbitros/coef.json')); F=c['orden']; A=T[T.parte=='aj']; rg={v:A[v].quantile([.01,.99]).values for v in F}; t=T.copy()
for v in F: t[v]=t[v].clip(*rg[v])
b_,mu,sd_=map(np.array,(c['b'],c['mu'],c['sd'])); T['lin']=c['media']+((T[F].values-mu)/sd_)@b_; T['top']=c['media']+((t[F].values-mu)/sd_)@b_; T['ajuste']=T.top-T.lin
Y=X.merge(T.drop(columns=['fecha','temp','to']),on='id',how='left'); Y['tt']=Y.trio+Y.ajuste
for e,ef in EP[1:2]+EP[3:]:
    x=Y[ef(Y)]; print(e,'fuera:',' '.join(f'{v}:{100*((x[v]<rg[v][0])|(x[v]>rg[v][1])).mean():.0f}%' for v in F if v!='to'),f'to:{100*((x.to<rg["to"][0])|(x.to>rg["to"][1])).mean():.0f}%'); s=x.tt<al; print('   entran SOLO por salirse',m(*W(x[s],0),q(x[s],0)),'| −4',m(*W(x[s],4),q(x[s],4)),'\n   con tope siguen entrando',m(*W(x[~s],0),q(x[~s],0)),'| −4',m(*W(x[~s],4),q(x[~s],4)))
print('medias al ajustar y en las señales: total',round(A.to.mean(),1),{e:round(X[ef(X)].to.mean(),1) for e,ef in EP},'hándicap',round(A.abs_sp.mean(),1),{e:round(X[ef(X)].s.mean(),1) for e,ef in EP})
