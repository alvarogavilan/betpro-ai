"""P1: primas publicadas ANTES de la última jornada (primas.csv, de resúmenes de prensa del buscador). ¿Rinden más que su media? ¿Más de la línea?"""
import pandas as pd,numpy as np,warnings; warnings.filterwarnings('ignore')
from importlib import util
def imp(n):
    s=util.spec_from_file_location(n,n+'.py'); m=util.module_from_spec(s); s.loader.exec_module(m); return m
c=imp('nfl_hitos_cuota'); D=c.D; N=c.N
W=pd.concat([pd.read_parquet(D+f'nfl/w{y}.parquet') for y in range(2021,2026)]); W=W[W.season_type=='REG'].copy(); W['k']=W.player_display_name.map(N); W['scr']=W.rushing_yards.fillna(0)+W.receiving_yards.fillna(0); W['td']=W.rushing_tds.fillna(0)+W.receiving_tds.fillna(0)
P=pd.read_csv('primas.csv'); A=pd.read_pickle(D+'nfl/props_todo.pkl'); R=[]
for x in P.itertuples():
    w=W[(W.season==x.season)&(W.k==N(x.jugador))].sort_values('week'); v=w[w.week<18][x.est].fillna(0).astype(float).values; u=w[w.week==18]
    if not len(w): print('no',x.jugador); continue
    a=A[(A.season==x.season)&(A.week==18)&(A.k==N(x.jugador))&(A.est==x.est)]
    vol={'receptions':'targets','receiving_yards':'targets','rushing_yards':'carries','scr':'touches','td':None}.get(x.est)
    if vol=='touches': w=w.assign(touches=w.carries.fillna(0)+w.targets.fillna(0)); u=w[w.week==18]
    R.append(dict(s=x.season,j=x.jugador,est=x.est,falta=x.falta,acum=v.sum(),meta=v.sum()+x.falta,media=v.mean(),y=float(u[x.est].fillna(0).iloc[0]) if len(u) else np.nan,p=(np.sum(v>=x.falta)+.5)/(len(v)+1),
      dv=(float(u[vol].fillna(0).iloc[0])/w[w.week<18][vol].fillna(0).mean()-1) if vol and len(u) else np.nan,lo=a.lo.iloc[0] if len(a) else np.nan,oo=a.oo.iloc[0] if len(a) else np.nan,ou=a.ou.iloc[0] if len(a) else np.nan,lv=a.lv.iloc[0] if len(a) else np.nan))
R=pd.DataFrame(R); R['h']=np.where(R.y.isna(),np.nan,R.y>=R.falta); print(R.round(2).to_string())
J=R[R.y.notna()]; r=J.y/J.media-1; J=J.assign(r=r,cerca=J.falta<=1.5*J.media)
def z(x): x=np.asarray(x,float); return f'n{len(x)} {x.mean():+.3f} z{x.mean()/(x.std(ddof=1)/np.sqrt(len(x))):+.1f}'
for n,q in(('todas',J),('a su alcance <=1,5 medias',J[J.cerca]),('  con pase/carrera (sin sacks ni TD)',J[J.cerca&~J.est.isin(['def_sacks','td'])])):
    print(n,'| rendimiento/media',z(q.r.clip(-1,4)),'| volumen',z(q.dv.dropna()),'| llega %.2f frente a su %.2f: '%(q.h.mean(),q.p.mean()),z(q.h.astype(float)-q.p))
q=J[J.cerca&J.oo.notna()]; g=np.where(q.y==q.lo,0,np.where(q.y>q.lo,q.oo-1,-1)); print('CUOTA REAL ene-2025, Más',z(g)); gu=np.where(q.y==q.lo,0,np.where(q.y<q.lo,q.ou-1,-1)); print('Menos',z(gu))
