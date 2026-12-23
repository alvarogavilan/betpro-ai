import sys,os,numpy as np,pandas as pd
AQ=os.path.dirname(os.path.abspath(__file__)); RA=os.path.join(AQ,'..','..','..'); sys.path.insert(0,AQ)
import futbol as f
F=pd.read_parquet(RA+'/biblioteca_datos/futbol/fd_europa_2005_2027.parquet'); F=F[F.Div.isin(f.DIV.values())].copy()
F['Date']=pd.to_datetime(F.Date).dt.normalize(); F=F[F.Date<'2024-06-01']; F['idx']=np.arange(len(F))
for c in ('BFECH','BFECD','BFECA'): F[c]=np.nan
E=f.leer_espn(sys.argv[1]); E=E[E.fecha<'2024-06-05']; M,_=f.cruzar(F,E); M=M[M.marcador_ok&M.completo]
P=f.filas(M); P['y']=(P.dispara&~P.gana).astype(float); cor=[1,1.2,1.35,1.5,1.75,2,2.5,3,4,6,10,1000]
P['b']=pd.cut(P.cuota,cor); T=P.groupby('b',observed=True).y.agg(['mean','size']); print('P(2 arriba y no gana), solo hasta mayo-2024'); print(T.assign(mean=(100*T['mean']).round(2)).T.to_string())
R=pd.read_pickle(sys.argv[1]+'/R.pkl'); R=R[(R.cuota_c<10)]; R['p']=pd.cut(R.cuota_c,cor).map(T['mean']).astype(float)
def tick(l): return np.select([l<2,l<3,l<4,l<6,l<10],[.01,.02,.05,.1,.2],.5)
meses=(R.fecha.max()-R.fecha.min()).days/30.4
def ev(R,c,nt):
    L=R.bfe_c+nt*tick(R.bfe_c); O=R.cuota_c; ls=O/(L-c); ql=-1+ls*(1-c); d=(R.dispara&~R.gana).values
    return ql,np.where(d,ql+O,ql),ls*(L-1)
rng=np.random.default_rng(1)
def linea(nom,x,p,r):
    if len(x)<20: print(nom,'n',len(x)); return
    d=(x.dispara&~x.gana); m=pd.Series(p*100,index=x.index).groupby(x.fecha.dt.to_period('M')).sum()
    print(f"{nom}: n {len(x)} ({len(x)/meses:.0f}/mes) gana {100*p.mean():+.2f}% z {p.mean()/p.std()*len(p)**.5:+.2f} · salta {100*d.mean():.2f}% (esperado {100*x.p.mean():.2f}%) · EV teórico {100*(x.ql+x.p*x.cuota_c).mean():+.2f}% · pérdida normal {100*x.ql.mean():+.2f}% · €/mes a 100€: real {p.sum()*100/meses:+.0f} teórico {(x.ql+x.p*x.cuota_c).sum()*100/meses:+.0f} · meses verdes {100*(m>0).mean():.0f}% ({len(m)}) peor {m.min():+.0f} · riesgo Betfair mediana {100*np.median(r):.0f}€ p90 {100*np.quantile(r,.9):.0f}€")
for c in(.02,.05):
    for nt in(0,1):
        ql,p,r=ev(R,c,nt); X=R.assign(ql=ql,pn=p,r=r); print(f'\n##### comisión {c:.0%}, lay {nt} salto(s) por encima de la foto')
        for nom,m in(('regla vieja ql>=-2%',X.ql>=-.02),('… sin precios raros (ql<=+1%)',(X.ql>=-.02)&(X.ql<=.01)),('EV>=0%',(X.ql+X.p*X.cuota_c>=0)&(X.ql<=.01)),('EV>=1%',(X.ql+X.p*X.cuota_c>=.01)&(X.ql<=.01)),('EV>=2%',(X.ql+X.p*X.cuota_c>=.02)&(X.ql<=.01))):
            x=X[m]; linea(nom,x,x.pn.values,x.r.values)
