"""Uso: extra.py <dir tm> <dir tablas>  Comprobación de la cuenta y sumas DESCRIPTIVAS (decididas después de ver el resultado; no son prueba)."""
import sys,warnings; warnings.filterwarnings('ignore')
import numpy as np,pandas as pd
sys.path.insert(0,__file__.rsplit('/',1)[0]); import prueba as p
P,D=sys.argv[1:3]; T8=pd.read_pickle(D+'/T8.pkl'); ex=lambda A:A.competition_id.isin(['NL1','TR1','RU1','UKR1','SC1'])|((A.competition_id=='FR1')&(A.season>=2025))
A=p.prep(T8.copy(),ex); B=p.prep(pd.read_pickle(D+'/TB.pkl'),lambda A:A.competition_id.isin(['BRA1','PL1','SA1','SER1','TS1'])); C=p.prep(T8.copy(),lambda A:(A.competition_id=='DK1')|((A.competition_id=='FR1')&(A.season<2025))); S=p.prep(pd.read_pickle(D+'/T6.pkl'))
l=pd.concat([pd.read_csv(P+'/'+f,usecols=['game_id','player_id']) for f in('game_lineups.csv.gz','appearances.csv.gz')]).drop_duplicates(); en=pd.MultiIndex.from_frame(l)
print('falta al partido que mi tabla llama «el que se pierde», si estaba apercibido y vio una amarilla (sin roja) / si no la vio:')
for X in(A,B,C,S):
    z=X[X.ap&(X.red_cards==0)&(X.perd>0)]; f=~pd.MultiIndex.from_arrays([z.perd,z.player_id]).isin(en); z=z.assign(f=f); print('  ',{c:f'{w[w.y==1].f.mean()*100:.0f}/{w[w.y==0].f.mean()*100:.0f}' for c,w in z.groupby('competition_id')})
g=lambda X:X[X.G1&X.top&X.ap]
for t,L in(('A+B+C, todo lo no visto',[A,B,C]),('A+B, no visto con regla exacta',[A,B]),('YA VISTAS',[S])):
    a=pd.concat([g(X) for X in L]); print(t,'n',len(a),' | '.join(f'{p.N[v]} {p.c1(a,v)}' for v in p.V)); p.vivo(t,pd.concat(L)); c=pd.concat([X[X.G1&X.top&~X.ap&~X.ap2] for X in L]); print('   control',' | '.join(f'{p.N[v]} {p.c1(c,v)}' for v in p.V)); c=pd.concat([X[X.G2&X.top&X.ap] for X in L]); print('   G2 grandes n',len(c),' | '.join(f'{p.N[v]} {p.c1(c,v)}' for v in p.V))
a,s=g(A),g(S)
for v in p.V:
    r=[(x[v].sum()/x['e_'+v].sum(),np.sqrt((x['e_'+v]*(1-x['e_'+v])).sum())/x['e_'+v].sum()) for x in(a,s)]; print('diferencia vistas − limpias A',p.N[v],round(r[1][0]-r[0][0],2),'z',round((r[1][0]-r[0][0])/np.hypot(r[0][1],r[1][1]),2),'| intervalo 95 % limpias',[round(r[0][0]+k*1.96*np.sqrt(a[v].sum())/a['e_'+v].sum(),2) for k in(-1,1)])
