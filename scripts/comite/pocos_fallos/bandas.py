"""¿Basta con jugar cuotas más bajas y seguras? Rinde de apostar a TODO por banda de cuota. Uso: bandas.py <fd_europa.parquet> <dir nfl con games.csv>"""
import sys,numpy as np,pandas as pd
F=pd.read_parquet(sys.argv[1]); B=[1,1.1,1.2,1.3,1.4,1.5,1.6,1.8,2,2.5,3.5,20]
def tabla(n,o,g):   # g: beneficio por 1 apostado
    d=pd.DataFrame({'o':np.asarray(o,float),'g':np.asarray(g,float)}).dropna(); d=d[d.o>1]; print('\n'+n,len(d))
    for (a,b) in zip(B,B[1:]):
        q=d[(d.o>a)&(d.o<=b)]
        if len(q)>=100: print(f'  {a:.2f}-{b:.2f} n {len(q):6d} acierta {(q.g>0).mean():.1%} hace falta {1/q.o.mean():.1%} rinde {100*q.g.mean():+.1f}% z {q.g.mean()/q.g.std()*len(q)**.5:+.1f}')
o=[];g=[]
for c,r in(('B365H','H'),('B365D','D'),('B365A','A')): v=F[c].astype(float); o.append(v); g.append(np.where(F.FTR==r,v-1,-1))
tabla('Futbol 1X2 Bet365',np.concatenate(o),np.concatenate(g))
o=[];g=[]; t=(F.FTHG+F.FTAG).astype(float)
for c,ok in(('B365>2.5',t>2.5),('B365<2.5',t<2.5)): v=F[c].astype(float); o.append(v); g.append(np.where(ok,v-1,-1))
tabla('Futbol 2,5 goles Bet365',np.concatenate(o),np.concatenate(g))
N=pd.read_csv(sys.argv[2]+'/games.csv',low_memory=False); N=N[N.result.notna()]; dec=lambda m:np.where(m>0,1+m/100,1+100/np.abs(m)); o=[];g=[]
for c,s in(('home_moneyline',1),('away_moneyline',-1)): v=dec(N[c].astype(float)); x=N.result*s; o.append(v); g.append(np.where(x>0,v-1,np.where(x==0,0,-1)))
tabla('NFL ganador',np.concatenate(o),np.concatenate(g))
