"""Uso: estudio.py <futbol_tiempo.csv.gz> <fd_europa.parquet>"""
import sys,numpy as np,pandas as pd
T=pd.read_csv(sys.argv[1],low_memory=False,parse_dates=['fecha']); T=T[T.tipo=='europa'].copy(); F=pd.read_parquet(sys.argv[2])
F=F[F['BFEC<2.5'].notna()][['Div','Date','HomeTeam','AwayTeam','BFEC>2.5','BFEC<2.5']].rename(columns={'Div':'div','Date':'fecha','HomeTeam':'local','AwayTeam':'visit'}); F['fecha']=pd.to_datetime(F.fecha); T=T.merge(F,on=['div','fecha','local','visit'],how='left')
u=T['PC<2.5'].fillna(T['AvgC<2.5']).fillna(T['BbAv<2.5']); o=T['PC>2.5'].fillna(T['AvgC>2.5']).fillna(T['BbAv>2.5']); T['p']=(1/u)/(1/u+1/o); T=T[T.p.between(.1,.9)&T.viento.notna()].copy(); T['y']=((T.gl+T.gv)<2.5).astype(int)
T['f']=np.where(T.fecha<'2019-07-01','E',np.where(T.fecha<'2022-07-01','L','C')); g=T.sort_values('fecha').groupby('local').viento; T['norm']=g.transform(lambda s:s.shift().rolling(60,min_periods=15).mean()); T['exc']=T.viento-T.norm
def neto(c,k): return 1+(c-1)*(1-k)
T['q']=.99/T.p; T['q2']=neto(T.q,.02); T['q5']=neto(T.q,.05); s=1/T['BFEC<2.5']+1/T['BFEC>2.5']; T['qb']=np.where(s.between(.99,1.05),T['BFEC<2.5'],np.nan)
z=lambda v:v.mean()/(v.std()/len(v)**.5) if len(v)>9 else np.nan
def fila(n,d):
    e=lambda x,c:x.y*x[c]-1; A,C=e(d[d.f!='C'],'q5'),e(d[d.f=='C'],'q5'); R=d[d.qb.notna()]; r2,r5=R.y*neto(R.qb,.02)-1,R.y*neto(R.qb,.05)-1; pp=lambda k:100*(d[d.f==k].y-d[d.f==k].p).mean()
    ok=e(d[d.f=='E'],'q5').mean()>0 and e(d[d.f=='L'],'q5').mean()>0 and z(A)>1.65 and C.mean()>0 and z(C)>1.65 and r5.mean()>0
    print(f"{n:30s} n {len(d):5d} acierta {d.y.mean():.1%} justa {d.p.mean():.1%} | pp E {pp('E'):+.1f} L {pp('L'):+.1f} C {pp('C'):+.1f} | com 5%: E {100*e(d[d.f=='E'],'q5').mean():+.1f} L {100*e(d[d.f=='L'],'q5').mean():+.1f} (z {z(A):+.2f}) CIEGO n {len(C)} {100*C.mean():+.1f}% z {z(C):+.2f} | com 2% ciego {100*e(d[d.f=='C'],'q2').mean():+.1f}% | Betfair REAL n {len(R)} 2% {100*r2.mean():+.1f}% 5% {100*r5.mean():+.1f}% z {z(r5):+.2f} {'<<< APRUEBA' if ok else ''}")
print(len(T),T.f.value_counts().to_dict(),'con Betfair',T.qb.notna().sum()); fila('todos',T); V=T.viento
for n,m in(('viento ≥25',V>=25),('viento ≥30',V>=30),('viento ≥35',V>=35),('viento ≥40',V>=40),('viento ≥50',V>=50),('racha ≥60',T.racha>=60),('racha ≥70',T.racha>=70),('12 km/h sobre lo normal',T.exc>=12),('18 km/h sobre lo normal',T.exc>=18),('≥30 sin lluvia',(V>=30)&(T.lluvia==0)),('≥30 justa <1,90',(V>=30)&(T.p>1/1.9)),('≥30 justa ≥1,90',(V>=30)&(T.p<=1/1.9))): fila(n,T[m])
def X(d): return np.c_[np.ones(len(d)),np.log(d.p/(1-d.p)),np.maximum(d.viento-15,0)/10,d.exc.fillna(0)/10,np.maximum(d.racha.fillna(d.viento*1.6)-40,0)/10,np.minimum(d.lluvia.fillna(0),10),np.maximum(5-d.temp.fillna(10),0)/5,np.maximum(d.temp.fillna(10)-24,0)/5]
A=T[T.f!='C']; b=np.r_[0,1,np.zeros(6)]; x=X(A)
for _ in range(30):
    pr=1/(1+np.exp(-x@b)); H=(x*(pr*(1-pr))[:,None]).T@x+np.diag([0,0]+[5]*6); b=b+np.linalg.solve(H,x.T@(A.y-pr)-np.r_[0,0,5*b[2:]])
print('coef (cte, justa, viento, exceso, racha, lluvia, frío, calor):',b.round(3)); T['m']=1/(1+np.exp(-X(T)@b))
for e in(.0,.01,.02,.03): fila(f'modelo EV neto ≥{e:.0%}',T[T.m*T.q5-1>=e])
