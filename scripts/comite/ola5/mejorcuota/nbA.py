import json,itertools,numpy as np,pandas as pd; from scipy.stats import norm
D=pd.read_pickle('N.pkl'); D=D[D.to.notna()&(D.nto>=3)].copy(); D['r']=D.h+D.a
M=D.groupby(['id','g']).mu.median().groupby('id').median(); D['M']=D.id.map(M); e=D.to%1==0; hi=np.where(e,D.to+.5,D.to); lo=np.where(e,D.to-.5,D.to); pO=1-norm.cdf((hi-D.M)/17.5); pU=norm.cdf((lo-D.M)/17.5)
D['evO']=pO*(D.qo-1)-pU; D['evU']=pU*(D.qu-1)-pO; z=D.r-D.to; D['uO']=np.where(z>0,D.qo-1,np.where(z<0,-1.,0)); D['uU']=np.where(z<0,D.qu-1,np.where(z>0,-1.,0))
S=['Betfair','Kambi','MGM','Caesars','DraftKings','ESPN BET','PointsBet','Titanbets']; arb=set(json.load(open('ids_arb.json'))); pis=set(json.load(open('ids_pista.json')))
def curva(X,l,nom):
    X=X[X.g.isin(S)].sort_values('ev'+l,ascending=False).drop_duplicates(['id','g']); U=X.pivot(index='id',columns='g',values='u'+l).reindex(columns=S).values; E=X.pivot(index='id',columns='g',values='ev'+l).reindex(columns=S).values; ok=(~np.isnan(E)).sum(1)>=3; U,E=U[ok],E[ok]; o=[]
    k1=(np.nanmean(U,1),np.nanmean(E,1))
    for k in(2,3):
        a=np.full((len(E),0),0.);b=a
        for c in itertools.combinations(range(len(S)),k):
            x=E[:,c]; v=~np.isnan(x).any(1); m=np.where(np.isnan(x),-9,x).argmax(1); a=np.c_[a,np.where(v,U[:,c][np.arange(len(x)),m],np.nan)]; b=np.c_[b,np.where(v,np.where(np.isnan(x),-9,x).max(1),np.nan)]
        da=50*(np.nanmean(a,1)-k1[0]); db=50*(np.nanmean(b,1)-k1[1]); o.append(f'{k} casas real {da.mean():+.2f}±{da.std()/len(da)**.5:.2f} / esperado {db.mean():+.2f}')
    # prudente
    q=X.pivot(index='id',columns='g',values='q'+l.lower()).reindex(columns=S).values[ok]; T=X.pivot(index='id',columns='g',values='to').reindex(columns=S).values[ok]; A=[];I=[]
    for a,b in itertools.combinations(range(len(S)),2):
        v=~np.isnan(T[:,a]+T[:,b]); ig=v&(T[:,a]==T[:,b]); I.append((ig.sum(),v.sum())); A+=list(.5*np.abs(q[ig,a]-q[ig,b])*.52)
    print(f'{nom:34s} n {len(E):5d} ·',' · '.join(o),f'· prudente 2 casas {50*np.mean(A):+.2f} (misma línea {100*sum(i for i,_ in I)/sum(j for _,j in I):.0f}%)',f'· {100*k1[0].mean():+.1f}% con 1 casa')
for l,n in(('U','Menos'),('O','Más')):
    curva(D,l,f'{n} todos'); curva(D[D.neu],l,f'{n} pista neutral')
curva(D[D.id.isin(pis)],'U','PISTA avisados'); curva(D[D.id.isin(arb)],'U','ÁRBITROS avisados (línea previa)')
print('\nBetfair contra cada casa, misma línea: % mejor cuota Betfair / la otra; Menos y Más'); B=D[D.g=='Betfair'].drop_duplicates('id').set_index('id')
for g in S[1:]:
    X=D[D.g==g].drop_duplicates('id').set_index('id'); j=B.join(X[['to','qo','qu']],rsuffix='2',how='inner'); i=j[j.to==j.to2]; print(f'  {g:10s} n {len(j)} igual {100*len(i)/len(j):.0f}% · Menos {100*(i.qu>i.qu2+.004).mean():.0f}/{100*(i.qu2>i.qu+.004).mean():.0f} cuota {i.qu.mean():.3f}/{i.qu2.mean():.3f} · Más {100*(i.qo>i.qo2+.004).mean():.0f}/{100*(i.qo2>i.qo+.004).mean():.0f} cuota {i.qo.mean():.3f}/{i.qo2.mean():.3f}')
