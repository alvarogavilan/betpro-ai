"""Modelo base (sin la conveniencia), ajustado SOLO en ENTRENO; predice todo ELEGIR. No toca CIEGO."""
import sys,numpy as np,pandas as pd; sys.path.insert(0,'.')
from comun import *
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
J,C=carga(); J=J[J.season<=2022]; go,ta,ca=(pd.read_pickle(D+f+'.pkl') for f in('goles','tarjetas','cambios')); O=[]
print('faltan en PRE',J[PRE].isna().sum().sum()); 
T=J[J.tit==1].copy(); T['m']=0; T['ok']=T.y; T['gd']=0
for m,F,c in [(0,T,PRE)]+[(m,None,PRE+VIV) for m in MS]:
    if F is None: F=foto(J,m,go,ta,ca)
    e=F.season<=2018; M=make_pipeline(StandardScaler(),LogisticRegression(max_iter=500)).fit(F.loc[e,c],F.ok[e]); F['p']=M.predict_proba(F[c])[:,1]
    v=~e; ll=lambda y,p:-np.mean(y*np.log(p)+(1-y)*np.log(1-p)); b=F.ok[e].mean()
    print(f'\nm {m}: n {e.sum()}+{v.sum()} tasa {b*100:.1f} / {F.ok[v].mean()*100:.1f} % · ELEGIR ratio {F.ok[v].sum()/F.p[v].sum():.3f} logloss {ll(F.ok[v],F.p[v]):.4f} constante {ll(F.ok[v],b):.4f}'); q=pd.qcut(F.p[v],10,duplicates='drop'); print('  deciles prometido→real',' '.join(f'{a*100:.1f}→{b_*100:.1f}' for a,b_ in zip(F.p[v].groupby(q).mean(),F.ok[v].groupby(q).mean())))
    print('  coef (por desviación típica)',' '.join(f'{n}{w:+.2f}' for n,w in sorted(zip(c,M[-1].coef_[0]),key=lambda t:-abs(t[1])) if abs(w)>.02))
    O.append(F[[x for x in F.columns if x in('game_id','player_id','season','competition_id','pos','cap','tasa','arb','casa','jor','una','valida','top','m','ok','p','gd','ymin','mot','y','lleva','j1','club','tit','sal','rk1','q1','rk2','riv') or (x[0]=='C' and x[1:2].isdigit())]])
pd.concat(O).to_pickle(D+'B.pkl')
