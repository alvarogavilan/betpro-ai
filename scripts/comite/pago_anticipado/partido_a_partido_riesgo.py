"""Robustez y riesgo de la regla partido a partido (comisión 5 %, un salto peor, EV ≥ 1 %, pérdida normal ≤ +1 %). Uso: ..._riesgo.py <pp.pkl>"""
import sys,numpy as np,pandas as pd
P=pd.read_pickle(sys.argv[1]); N=P[P.nue&np.isfinite(P.L)&(P.L>1.01)&(P.O<12)].copy(); mes=(N.fecha.max()-N.fecha.min()).days/30.4
tick=lambda l: np.select([l<2,l<3,l<4,l<6,l<10],[.01,.02,.05,.1,.2],.5)
def regla(c,nt,u=.01):
    x=N.copy(); L=x.L+nt*tick(x.L); s=x.O/(L-c); x['ql']=-1+s*(1-c); x['ev']=x.ql+x.pm*x.O; x['pn']=np.where(x.y==1,x.ql+x.O,x.ql); x['r']=s*(L-1); return x[(x.ev>=u)&(x.ql<=.01)]
x=regla(.05,1); f=lambda g:pd.Series(dict(n=len(g),mes=len(g)/mes,EV=100*g.ev.mean(),real=100*g.pn.mean(),salta=100*g.dis.mean(),promo=100*g.y.mean()))
print(x.groupby('Div').apply(f,include_groups=False).round(1).sort_values('n',ascending=False).to_string())
top=['E0','E1','SP1','D1','I1','F1','P1','N1','SP2','D2','I2','F2','B1','T1','SC0','G1']; y=x[x.Div.isin(top)]; print('solo primeras y segundas (16 ligas)',f(y).round(2).to_dict(),'z',round(y.pn.mean()/y.pn.std()*len(y)**.5,2))
print('sin precios dudosos (Bet365 nunca más de un 3 % por debajo/encima):'); z=x[x.ql.between(-.2,0)]; print(f(z).round(2).to_dict(),'z',round(z.pn.mean()/z.pn.std()*len(z)**.5,2))
print(x.groupby(pd.cut(x.O,[1,2,3,4,6,12])).apply(f,include_groups=False).round(1).to_string()); print(x.groupby(x.fecha.dt.to_period('Q')).apply(f,include_groups=False).round(1).to_string())
print('de las que van 2 arriba, no ganan',round(100*x.y.sum()/x.dis.sum(),1),'% · dinero retenido en Betfair por día a 100 €: mediana',round(100*x.groupby('fecha').r.sum().median()),'p90',round(100*x.groupby('fecha').r.sum().quantile(.9)),'máx',round(100*x.groupby('fecha').r.sum().max()))
rng=np.random.default_rng(5); O,Q,p=x.O.values,x.ql.values,x.pm.values; pc=x.y.sum()/x.dis.sum(); d=np.clip(p/pc,0,.6); nm=len(x)/mes
def sim(cierra,meses,B=8000):
    k=rng.poisson(nm*meses,B); m=k.max(); i=rng.integers(0,len(x),(B,m)); u=rng.random((B,m)); v=rng.random((B,m)); on=np.arange(m)<k[:,None]
    g=np.where(u<d[i],(pc*O[i]*.85 if cierra else np.where(v<pc,O[i],0)),0)+Q[i]; return 100*(g*on).sum(1)
for nom,c in(('dejar correr el partido',0),('cerrar en Betfair al ponerse 2 arriba (se deja un 15 % por el camino)',1)):
    a=sim(c,1); b=sim(c,12); print(f'{nom}: mes medio {a.mean():+.0f} €, meses en verde {100*(a>0).mean():.0f} %, 1 mes malo de cada 10 {np.quantile(a,.1):+.0f} € · año medio {b.mean():+.0f} €, años en verde {100*(b>0).mean():.0f} %, 1 año malo de cada 10 {np.quantile(b,.1):+.0f} €')
