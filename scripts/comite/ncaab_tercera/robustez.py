# Uso: robustez.py <ncaab.pkl> <caja.pkl> <sel.pkl.fin>
import sys,time,numpy as np,pandas as pd
D=pd.read_pickle(sys.argv[1]); D['id']=D.id.astype(int); B=pd.read_pickle(sys.argv[2]); D=D.join(B[['ofic']],on='id').set_index('id'); J=pd.read_pickle(sys.argv[3]); D=D.loc[J['id']].reset_index(); X,nom,zt,ok,ya,dia,af,pn=[J[k] for k in ('X','nom','zt','ok','ya','dia','af','pn')]
tp=D.temp.values; f=np.where(tp<=2015,1,np.where(tp<=2019,2,3)); pts=(D.ph+D.pa).values; to=D.to.values; qu=D.qu.where(D.qu.between(1.6,2.3),1.909).values
def U(q=0.,c=1.): l=to-q; return np.where(pts<l,qu*c-1,np.where(pts>l,-1.,0))
u=U(); inf=lambda x:(len(x),100*(x>0).sum()/max(1,(x!=0).sum()),100*x.mean(),x.mean()/(x.std(ddof=1)/len(x)**.5)) if len(x)>20 else (len(x),0,0,0); tx=lambda x:'n %5d %.1f%% %+5.1f%% z %+.2f'%inf(x)
def pred(X,cols=None):
    A_=X if cols is None else X[:,cols]; P=np.full(len(X),np.nan)
    def aj(t,p):
        mu,sd=A_[t].mean(0),A_[t].std(0)+1e-9; Z=(A_[t]-mu)/sd; b=np.linalg.solve(Z.T@Z+300*np.eye(Z.shape[1]),Z.T@(zt[t]-zt[t].mean())); P[p]=zt[t].mean()+((A_[p]-mu)/sd)@b
    for y in sorted(set(tp[f==1])): aj(ok&(f==1)&(tp!=y),ok&(tp==y))
    aj(ok&(f==1),ok&(f==2)); aj(ok&(f<3),ok&(f==3)); return P
def sel(P,p):
    s=np.zeros(len(P),bool)
    for y,b in ((1,1),(2,1),(3,2)): s|=ok&(f==y)&(P<=np.quantile(P[ok&(f<=b)],p))
    return s
tres=lambda s,v=u:' | '.join(tx(v[s&(f==y)]) for y in (1,2,3))
P=pred(X); s=sel(P,.1); c=s&(f==3); print('base            ',tres(s)); assert abs(np.nanmax(np.abs(P[ok]-J['P'][ok])))<1e-6
for p in (.03,.05,.07,.15,.2,.3): print(f'1. corte {p:.0%}     ',tres(sel(P,p)))
print('2. 1 punto peor ',tres(s,U(1))); print('   2 puntos peor',tres(s,U(2))); print('   cuota −3 %   ',tres(s,U(0,.97))); fx=np.where(u>0,.83,u); print('   cuota fija 1,83',tres(s,fx)); fx=np.where(u>0,.87,u); print('   cuota fija 1,87',tres(s,fx))
O=[x.split('|')[:3] if isinstance(x,str) and x else [] for x in D.ofic]; idx=np.where(c)[0]; g={}; e={}
for r in idx:
    for y in O[r]: g[y]=g.get(y,0)+u[r]
    for y in (D.h.values[r],D.a.values[r]): e[y]=e.get(y,0)+u[r]
b3=sorted(g,key=g.get)[-3:]; e3=sorted(e,key=e.get)[-3:]; print('3. sin los 3 mejores árbitros',tx(u[[r for r in idx if not set(b3)&set(O[r])]]),'| sin los 3 mejores equipos',tx(u[[r for r in idx if D.h.values[r] not in e3 and D.a.values[r] not in e3]]))
def zd(x): d=pd.DataFrame(dict(d=dia[x],u=u[x])).groupby('d').u.agg(['sum','size']); m=u[x].mean(); return m/(np.sqrt(((d['sum']-m*d['size'])**2).sum())/x.sum())
print('4. z por día en ciego',round(zd(c),2),'| en las tres fases',round(zd(s),2),tx(u[s]))
i=lambda *a:[k for k,v in enumerate(nom) if v in a]
for t,q in (('sin trío',[k for k,v in enumerate(nom) if v not in('trío','trío10')]),('sin pista',[k for k,v in enumerate(nom) if v not in('pista','pista3')]),('solo línea y hándicap',i('línea','hándicap')),('solo trío',i('trío')),('trío, línea y hándicap',i('trío','línea','hándicap')),('sin línea ni hándicap',[k for k,v in enumerate(nom) if v not in('línea','hándicap')])): print(f'6. {t:22s}',tres(sel(pred(X,q),.1)))
print('7. fuera de las reglas',tres(s&~ya),'| todo',tx(u[s&~ya]),'z por día',round(zd(s&~ya),2)); na=np.isnan(af); print('   la regla no tenía dato',tres(s&~ya&na)); print('   la regla sí puntuó    ',tres(s&~ya&~na))
A_=ok&ya; T=ok&(ya|s)
for t,x in (('las dos reglas de ahora',A_),('con la nueva',T),('solo la nueva',s)):
    y=x&(tp>=2020); d=pd.Series(u[y]).groupby(dia[y]).sum(); m=pd.Series(u[y]).groupby(pd.to_datetime(D.fecha.values[y]).strftime('%Y-%m')).sum(); ex=pd.Series(u[y]).groupby(tp[y]).agg(['size','sum']).round(0)
    print('8.',t,tx(u[y]),f'días verdes {100*(d>0).mean():.0f}% de {len(d)}, rojos {100*(d<0).mean():.0f}%, meses verdes {(m>0).sum()}/{len(m)}, peor mes {m.min():.0f}, total {u[y].sum():+.0f}')
print('   nueva por temporada (todas)',' '.join(f'{y}:{100*u[s&(tp==y)].mean():+.0f}%({(s&(tp==y)).sum()})' for y in sorted(set(tp)))); fu=s&~ya; print('   fuera por temporada',' '.join(f'{y}:{100*u[fu&(tp==y)].mean():+.0f}%({(fu&(tp==y)).sum()})' for y in sorted(set(tp)) if (fu&(tp==y)).sum()))
print('   margen: acierta en ciego con +2',round(100*(pts[c]<to[c]+2).sum()/(pts[c]!=to[c]+2).sum(),1),'con +4',round(100*(pts[c]<to[c]+4).sum()/(pts[c]!=to[c]+4).sum(),1),'· residuo medio',round((pts-to)[c].mean(),2))
import warnings; warnings.filterwarnings('ignore'); oo=D.too.notna().values&ok&D.neu.astype(bool).values&(pn<=-3.19); w=lambda l:np.where(pts<l,.909,np.where(pts>l,-1.,0)); q=(w(D.too.values)-w(to))[oo]; print('22. pista, apertura menos cierre',f'{100*q.mean():+.1f} puntos por apuesta, z {q.mean()/(q.std(ddof=1)/len(q)**.5):+.2f}, n {len(q)}')
rng=np.random.default_rng(7); t0=time.time(); R=[]; k=i('trío','trío10'); I=np.where(ok)[0]; ordn=np.argsort(dia[I],kind='stable'); I=I[ordn]
while len(R)<500 and time.time()-t0<400:
    Y=X.copy(); p=np.lexsort((rng.random(len(I)),dia[I])); Y[np.ix_(I,k)]=X[np.ix_(I[p],k)]; z=sel(pred(Y),.1); R.append((u[z&(f==3)].mean(),u[z].mean()))
R=np.array(R); print(f'5. azar {len(R)} repartos: ciego media {100*R[:,0].mean():+.1f}% máx {100*R[:,0].max():+.1f}%, iguales o mejores {(R[:,0]>=u[c].mean()).sum()}; tres fases máx {100*R[:,1].max():+.1f}% iguales o mejores {(R[:,1]>=u[s].mean()).sum()}')
