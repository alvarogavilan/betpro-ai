import numpy as np,pandas as pd,warnings; warnings.filterwarnings('ignore')
N=pd.read_pickle('N.pkl').merge(pd.read_pickle('J.pkl'),on='id',how='left')
N=N[(N.temp>=2012)&N.sp.notna()&N.to.notna()&(N.nper>=4)].copy(); N['ab']=N.sp.abs(); hf=(N.sp<0)|((N.sp==0)&(N.index%2==0))
fm=np.where(hf,N.mar,-N.mar); m1=np.where(hf,N.h1-N.a1,N.a1-N.h1); Y={}; PB=((N.fh==N.ph)&(N.fa==N.pa)).values
Y['prórroga: sí']=(N.nper>4)*1.; Y['prórroga: no']=(N.nper==4)*1.
Y['total par']=((N.pts%2)==0)*1.; Y['total impar']=((N.pts%2)==1)*1.
for a,b in((1,5),(6,10),(11,15),(16,20),(21,25),(26,99)): Y[f'favorito gana de {a}-{b}']=((fm>=a)&(fm<=b))*1.; 
for a,b in((1,5),(6,10),(11,15),(16,99)): Y[f'no fav gana de {a}-{b}']=((fm<=-a)&(fm>=-b))*1.
Y['final a 5 o menos']=(np.abs(fm)<=5)*1.; Y['final a 3 o menos']=(np.abs(fm)<=3)*1.
Q=np.stack([(N[f'hq{i}']+N[f'aq{i}']).values for i in(1,2,3,4)],1); mx=Q.max(1); un=(Q==mx[:,None]).sum(1)==1
for i in range(4): Y[f'cuarto con más puntos: {i+1}.º']=((Q[:,i]==mx)&un)*1.
Y['cuarto con más puntos: empate']=(~un)*1.
Y['1.ª mitad > 2.ª (con prórroga)']=((N.h1+N.a1)>(N.pts-N.h1-N.a1))*1.; Y['2.ª mitad >= 1.ª (con prórroga)']=((N.h1+N.a1)<=(N.pts-N.h1-N.a1))*1.
for s,n in((1,'fav'),(-1,'no fav')):
    for t,k in((1,'fav'),(-1,'no fav')): Y[f'doble resultado {n}/{k}']=((np.sign(m1)==s)&(np.sign(fm)==t))*1.
Y['doble resultado empate/fav']=((m1==0)&(fm>0))*1.; Y['doble resultado empate/no fav']=((m1==0)&(fm<0))*1.
qd=np.stack([np.where(hf,N[f'hq{i}']-N[f'aq{i}'],N[f'aq{i}']-N[f'hq{i}']) for i in(1,2,3,4)],1)
Y['fav gana los 4 cuartos']=(qd>0).all(1)*1.; Y['no fav gana algún cuarto']=(qd<0).any(1)*1.; Y['fav gana 1.er cuarto y partido']=((qd[:,0]>0)&(fm>0))*1.
for n in(10,15,20,30): r=np.where(hf,N[f'r{n}'],1-N[f'r{n}']); Y[f'fav llega antes a {n}']=np.where(PB,r,np.nan); Y[f'no fav llega antes a {n}']=np.where(PB,1-r,np.nan)
r=np.where(hf,N.ult,1-N.ult); Y['fav mete la última canasta']=np.where(PB,r,np.nan); Y['no fav mete la última canasta']=np.where(PB,1-r,np.nan)
r=np.where(hf,N.pri,1-N.pri); Y['fav mete la primera canasta']=np.where(PB,r,np.nan)
w=np.where(hf,N.maxa,N.maxh); Y['fav va 10+ abajo y gana']=np.where(PB,(w>=10)&(fm>0),np.nan)
def X(ab,to): ab=np.asarray(ab,float); to=np.asarray(to,float); return np.stack([np.ones_like(ab),ab/8,(ab/8)**2,(to-220)/10],-1)
def fit(x,y,it=12):
    b=np.zeros(x.shape[1])
    for _ in range(it): p=1/(1+np.exp(-x@b)); b+=np.linalg.solve((x*(p*(1-p))[:,None]).T@x+1e-3*np.eye(len(b)),x.T@(y-p))
    return b
sg=lambda z:1/(1+np.exp(-z)); rng=np.random.default_rng(7); x=X(N.ab,N.to); R=[]
GR=[(1.5,228),(4.5,228),(7.5,228),(11,228),(14.5,228),(4.5,212),(4.5,242)]; te=N.temp.values; di=N.fecha.values
for k,y in Y.items():
    y=np.asarray(y,float); ok=~np.isnan(y); a=ok&(te<=2020); b=ok&(te>2020); B=fit(x[a],y[a]); p=sg(x[b]@B)
    z=(y[b].sum()-p.sum())/np.sqrt((p*(1-p)).sum()); u=ok&(te>=2018); BB=fit(x[u],y[u]); yy,xx=y[u],x[u]; ud,inv=np.unique(di[u],return_inverse=True); idx=[np.nonzero(inv==i)[0] for i in range(len(ud))]
    G=X(*np.array(GR).T); S=[]
    for _ in range(120):
        ii=np.concatenate([idx[i] for i in rng.integers(0,len(ud),len(ud))]); S.append(sg(G@fit(xx[ii],yy[ii],8)))
    lo=np.percentile(S,2.5,axis=0); pp=sg(G@BB)
    d=dict(mercado=k,n=int(u.sum()),real=yy.mean(),visto21=y[b].mean(),prev21=p.mean(),z21=z)
    for (h,t),q,l in zip(GR,pp,lo): d[f'{h}/{t}']=f'{100*q:.1f}% {1.03/l:.2f}'
    R.append(d)
R=pd.DataFrame(R); R.to_csv('especiales.csv',index=False); pd.set_option('display.width',250); print(R.round(3).to_string(index=False))
# hándicap y total alternativos: cuánto vale mover la línea k puntos (residuo frente al cierre; los empates se devuelven)
M=N[N.temp>=2018]; rh=(np.where(hf,N.mar,-N.mar)-N.ab)[N.temp>=2018]; rt=(M.pts-M.to).values
print('desv. hcap',rh.std().round(2),'total',rt.std().round(2),'media',rh.mean().round(2),rt.mean().round(2))
for nom,r,g in(('no favorito +k',-rh,M.ab.values),('favorito +k (menos exigente)',rh,M.ab.values),('Más con línea k más baja',rt,M.to.values),('Menos con línea k más alta',-rt,M.to.values)):
    for lab,c in((('hcap<6',g<6),('hcap>=6',g>=6)) if 'fav' in nom else (('total<222',g<222),('total>=222',g>=222))):
        s=[]
        for k in(0,2,4,6,8,10,15):
            v=r[c]+k; v=v[v!=0]; p=(v>0).mean(); s.append(f'+{k}: {100*p:.1f}% min {1.03/(p-1.96*np.sqrt(p*(1-p)/len(v))):.2f}')
        print(f'{nom:30s}{lab:12s}n{c.sum():5d}  '+' · '.join(s))
# margen exacto
f=pd.Series(fm[N.temp>=2018]); print('margen exacto más repetido del favorito',(f.value_counts(normalize=True).head(8)*100).round(2).to_dict())
# por era: cuarto con más puntos y última canasta
E=pd.DataFrame({k:np.asarray(v,float) for k,v in Y.items() if 'cuarto con' in k or 'última' in k or 'sí' in k or '20' in k or 'total par' in k},index=N.index); print(E.groupby(N.temp).mean().round(3).T.to_string())
