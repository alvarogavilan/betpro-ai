import numpy as np,pandas as pd; from scipy.stats import norm,poisson; from scipy.optimize import brentq
def r(x,k):
    x=x.dropna(); k=k.loc[x.index]; n=len(x)
    if n<5: return f'n {n}'
    m=x.mean(); return f'n {n:5d} ROI {100*m:+5.1f}% z {m*n/np.sqrt(((x-m).groupby(k).sum()**2).sum()):+.2f}'
u=pd.read_pickle('/home/user/ag_datos/trara/uni_x.pkl'); u=u[u.ap.notna()&u.qh.notna()&u.qa.notna()].copy(); ph=(1/u.qh)/(1/u.qh+1/u.qa); pf=np.maximum(ph,1-ph); e=u[u.y==2024]; s=(e.ph-e.pa).std(); print('desv diferencia 2024',round(s,2),'| acierto del favorito',round(((u.ph>u.pa)==(ph>.5)).mean(),3)); u['deb']=u.ap/2-s*norm.ppf(pf.clip(.5,.97))/2
g=lambda d,mas:pd.Series(np.where(d.pts==d.ap,0,np.where((d.pts>d.ap)==mas,(d.qo_ if mas else d.qu_).fillna(1.87)-1,-1.)),d.index)
lo,hi=u.deb[u.y==2024].quantile([.1,.9]); print('cortes',round(lo,2),round(hi,2))
for n,k,m in(('débil bajo → Más',u.deb<=lo,True),('débil alto → Menos',u.deb>=hi,False),('todos → Más',u.deb>-99,True)): print('UNI',n,{y:r(g(u[k&(u.y==y)],m),u.d.astype(str)) for y in(2024,2025)})
T=pd.read_pickle('/home/user/ag_datos/futbol-tiempo/partidos.pkl'); n=lambda c:pd.to_numeric(T[c],errors='coerce'); D=pd.DataFrame(dict(dia=pd.to_datetime(T.Date,format='mixed',dayfirst=True),g=n('gl')+n('gv'),o=n('Avg>2.5').fillna(n('BbAv>2.5')),u=n('Avg<2.5').fillna(n('BbAv<2.5')),ah=n('AHh').fillna(n('BbAHh')),bo=n('B365>2.5'),bu=n('B365<2.5'))).dropna(subset=['g','o','u','ah']); po=(1/D.o)/(1/D.o+1/D.u); X=np.linspace(1,6,501); D['T']=np.interp(po,1-poisson.cdf(2,X),X); D['deb']=(D['T']-D.ah.abs())/2; D['f']=np.where(D.dia<'2021-07-01','E',np.where(D.dia<'2023-07-01','L','C')); print('fútbol',len(D),D.f.value_counts().to_dict(),D.deb.describe().round(2).to_dict())
for t,mas,c in((.55,1,'o'),(.65,1,'o'),(.75,1,'o'),(1.45,0,'u')):
    k=(D.deb<=t) if mas else (D.deb>=t); d=D[k]; w=(d.g>2.5)==bool(mas); x=pd.Series(np.where(w,d[c]-1,-1.),d.index); b=pd.Series(np.where(w,d['b'+c]-1,-1.),d.index).where(d['b'+c].notna()); print('FÚTBOL débil','≤' if mas else '≥',t,'Más' if mas else 'Menos',{f:r(x[d.f==f],d.dia) for f in 'EL'},'| Bet365',{f:r(b[d.f==f],d.dia) for f in 'EL'})
