"""Uso: otros.py <base.pkl>"""
import sys,numpy as np,pandas as pd
B=pd.read_pickle(sys.argv[1]); B=B[B['to'].gt(0)&B.ph.notna()].copy(); B['t']=pd.to_datetime(B.t,utc=True); B=B.sort_values('t').reset_index(drop=True); B['pt']=B.ph+B.pa
B['par']=[l+'|'+'|'.join(sorted((str(a),str(b)))) for l,a,b in zip(B.liga,B.h,B.a)]; g=B.groupby('par'); dd=(B.t-g.t.shift(1)).dt.total_seconds()/86400; B['pre']=g['to'].shift(1).where(dd.between(.4,4.5)); B['b']=(B.pt-B['to']).groupby(B.par).shift(1); B=B[B.pre.notna()]
def inf(u): u=np.asarray(u,float); return f'n {len(u):4d} {100*u.mean():+6.1f}% z {u.mean()/(u.std()/len(u)**.5):+5.2f}' if len(u)>20 else f'n {len(u):4d}              '
print(B.groupby('dep').agg(n=('pt','size'),ap=('toap','count'),ligas=('liga','nunique')).to_string())
for dep,D in B.groupby('dep'):
    for nom,col in (('apertura','toap'),('cierre','to')):
        X=D[D[col].gt(0)].copy()
        if len(X)<400: continue
        X['a']=X.pre-X[col]; X['f']=np.where(X.t<X.t.quantile(.5),1,np.where(X.t<X.t.quantile(.75),2,3)); s=0
        for v in('a','b'):
            sd=X[X.f==1].groupby('liga')[v].std().reindex(X.liga).values; s=s+np.nan_to_num(X[v].values/np.where(sd>0,sd,np.nan))
        X['s']=s; X=X[(X.a.abs()>0)|(X.b!=0)]; L=X[col]
        for lado,m,u in (('Menos',X.s<=X[X.f==1].s.quantile(.2),np.where(X.pt<L,X.qu.fillna(1.909).clip(1.5,2.6)-1,np.where(X.pt>L,-1.,0))),('Más',X.s>=X[X.f==1].s.quantile(.8),np.where(X.pt>L,X.qo.fillna(1.909).clip(1.5,2.6)-1,np.where(X.pt<L,-1.,0)))):
            print(f'{dep:12s} {nom:8s} {lado:5s}',' | '.join(inf(u[(m&(X.f==f)).values]) for f in(1,2,3)))
