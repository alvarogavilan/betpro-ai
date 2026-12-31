"""D. Rugby 2008-2026 (ESPN, sin cuotas): visitante extranjero en la meseta sudafricana frente a la costa. Elo propio. Uso: d_rugby.py <carpeta altpaises>"""
import sys,gzip,json,numpy as np,pandas as pd
F=[]
for k in range(4):
    for r in map(json.loads,gzip.open(f'{sys.argv[1]}/altpaises__{k}.jsonl.gz','rt')):
        h,a=r['eq'].get('home'),r['eq'].get('away')
        if r['s']!='rugby' or not r['fin'] or not h or not a: continue
        try: x,y=float(h['pts']),float(a['pts'])
        except (TypeError,ValueError): continue
        l=[h['lin'],a['lin']]; ok=min(map(len,l))>=2 and all(isinstance(z,(int,float)) for e in l for z in e[:2]) and sum(l[0][:2])==x and sum(l[1][:2])==y and l[0][0]+l[1][0]>0
        F.append(dict(l=r['l'],t=r['t'],c=r['vc'],neu=bool(r['neu']),h=h['id'],a=a['id'],hn=h['nom'],an=a['nom'],x=x,y=y,g2=(l[0][1]-l[1][1]) if ok else np.nan,g1=(l[0][0]-l[1][0]) if ok else np.nan))
X=pd.DataFrame(F).drop_duplicates(['t','h','a']).sort_values('t'); X=X[X.x+X.y>0]; R={}; e=[]
for h,a,x,y,n in zip(X.h,X.a,X.x,X.y,X.neu): d=R.get(h,1500)-R.get(a,1500)+(0 if n else 90); e.append(d); s=1/(1+10**(-d/400)); k=30*(1+min(abs(x-y),30)/15)*((x>y)+.5*(x==y)-s); R[h]=R.get(h,1500)+k; R[a]=R.get(a,1500)-k
X['e']=e; X['gd']=X.x-X.y; X['w']=(X.gd>0)*1.; X['tot']=X.x+X.y; ME={'Johannesburg','Pretoria','Bloemfontein','Witbank','Potchefstroom','Welkom'}; CO={'Durban','Cape Town','Port Elizabeth','Gqeberha','East London','George','Nelspruit','Mbombela','Stellenbosch'}
SA=X[X.c.isin(ME|CO)].groupby('hn').size(); SA=set(SA[SA>=3].index); X=X[~X.neu]; X['ext']=~X.an.isin(SA); X['me']=X.c.isin(ME)&X.hn.isin(SA); X['co']=X.c.isin(CO)&X.hn.isin(SA)
def ef(Z,yc,ds):
    Z=Z[Z[yc].notna()]; M=np.c_[np.ones(len(Z)),Z.e/100,(Z.e/100)**3,*[d[Z.index]*1. for d in ds]].astype(float); y=Z[yc].values; b=np.linalg.lstsq(M,y,rcond=None)[0]; r=y-M@b; V=np.linalg.inv(M.T@M); se=np.sqrt(np.diag(V@((M*r[:,None]).T@(M*r[:,None]))@V)); return ' · '.join(f'{v:+.2f} (z {v/s:+.1f}, n {int(d[Z.index].sum())})' for v,s,d in zip(b[-len(ds):],se[-len(ds):],ds))
if __name__=='__main__':
    print('partidos',len(X),'equipos sudafricanos',sorted(SA))
    a,b=X.me&X.ext,X.co&X.ext; print('Añadido al Elo: [extranjero en la meseta, extranjero en la costa sudafricana]')
    for c,t in(('w','prob. de ganar el local'),('gd','diferencia de puntos'),('g1','dif. 1.ª parte'),('g2','dif. 2.ª parte'),('tot','puntos totales')): print(f'  {t}:',ef(X,c,[a,b]))
    print('Por épocas, diferencia de puntos'); X['y_']=X.t.str[:4].astype(int)
    for p,q in((2008,2013),(2013,2018),(2018,2022),(2022,2027)): Z=X[X.y_.between(p,q-1)]; print(' ',p,q-1,ef(Z,'gd',[a,b]))
    print('Selección sudafricana (mismo equipo): meseta y costa',ef(X[X.l.isin(['289234','244293','268565'])],'gd',[X.me&(X.hn=='South Africa'),X.co&(X.hn=='South Africa')]))
    for n,k in(('meseta',a),('costa',b)): z=X[k]; print(n,'local gana',round(z.w.mean()*100,1),'% · n',len(z),z.hn.value_counts().head(6).to_dict())
