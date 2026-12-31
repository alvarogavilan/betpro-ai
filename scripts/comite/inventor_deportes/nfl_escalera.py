"""¿Paga la línea ALTERNATIVA justo en el número que necesita? Probabilidad que implica la línea principal real (reparto empírico de y/línea en 30.000 props) frente a lo ocurrido. Última jornada de 2024 (cuota real) y placebo jornadas 8-15."""
import pandas as pd,numpy as np,warnings; warnings.filterwarnings('ignore')
D='/home/user/ag_datos/ola2_inventor_deportes/'
A=pd.read_pickle(D+'nfl/props_todo.pkl'); A['L']=A.lv.fillna(A.lo).astype(float); A=A[A.L>0]; A['y']=A.y.astype(float)
def pm(est,L,need):
    b=A[(A.est==est)&(A.week<17)&A.L.between(L*.8,L*1.25)]; return ((b.y/b.L)>=(need/L)-1e-9).mean() if est.endswith('yards') else (b.y+(L-b.L)*0>=need).mean() if len(b[(b.L-L).abs()<.01])<150 else (b[(b.L-L).abs()<.01].y>=need).mean()
H=pd.read_pickle(D+'nfl/hitos.pkl'); H['est']=H.est.map({'recyd':'receiving_yards','ruyd':'rushing_yards','rec':'receptions','pasyd':'passing_yards'}); H=H[H.est.notna()&(H.r>.1)&(H.r<=1.5)&(H.s>=2024)].rename(columns={'s':'season','w':'week','p':'player_id'})
Q=A[['season','week','player_id','est','L','y']].merge(H[['season','week','player_id','est','falta','rest','nom']],on=['season','week','player_id','est'])
Q['pm']=[pm(a,b,c) for a,b,c in zip(Q.est,Q.L,Q.falta)]; Q['h']=Q.y>=Q.falta
Q['mitad']=np.where(Q.season==2024,Q.rest,Q.rest)
def f(q): e=q.h-q.pm; g=e.groupby(q.player_id).sum() if 0 else e; return f'n{len(q)} ocurre {q.h.mean():.3f} línea dice {q.pm.mean():.3f} dif {e.mean():+.3f} z{e.mean()/(e.std()/np.sqrt(len(q))):+.1f}'
for n,q in (('última jornada 2024',Q[(Q.rest==0)]),('penúltima 2024',Q[Q.rest==1]),('2-3 antes',Q[Q.rest.isin([2,3])]),('4-9 antes',Q[Q.rest>=4])): print(n,f(q))
P=pd.read_csv('primas.csv'); import re
N=lambda s:re.sub(r'(jr|sr|ii|iii|iv)$','',re.sub(r'[^a-z ]','',str(s).lower()).strip()).replace(' ','')
P['k']=P.jugador.map(N); X=A[A.week==18].merge(P[P.season==2024],on=['season','k','est']); X['pm']=[pm(a,b,c) for a,b,c in zip(X.est,X.L,X.falta)]; X['h']=X.y>=X.falta; X['player_id']=X.k
print('primas enero 2025',f(X)); print(X[['jugador','est','falta','L','y','pm','h']].round(2).to_string())
