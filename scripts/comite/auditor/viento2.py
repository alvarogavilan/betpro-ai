import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from base import *
G=pd.read_pickle(S+'nfl.pkl'); A=G[G.aire].copy(); A['v']=A.wind.fillna(A.f0); R=lambda x,l,q=1.87:r(liq(x.total,x[l],q))
VIV='BUF MIA NE NYJ NYG BAL CIN CLE PIT JAX TEN DEN KC PHI WAS CHI GB CAR TB SF SEA'.split(); A=A[A.home_team.isin(VIV)&(A.roof=='outdoors')]
B=G[G.b365.between(28,65)&G.md.notna()].copy(); B['dif']=B.total_line-B.b365
print('Bet365 (ESPN) frente a nflverse, todos los partidos:',B.dif.mean().round(2),'mediana',B.dif.median(),'| por temporada',B.dif.groupby(B.season).mean().round(2).to_dict(),'| iguales',(B.dif==0).mean().round(2))
W=B.index.isin(A[A.v>=10].index); print('  con viento ≥10:',B.dif[W].mean().round(2),'sin:',B.dif[~W].mean().round(2),'| Más/Menos todos a Bet365',R(B,'b365'),'| nflverse',R(B,'total_line'))
x=B[W]; print('  cuota Bet365 Menos media',x.qb.mean().round(3),'| diferencias',x.dif.round().value_counts().sort_index().to_dict()); print('  sin las diferencias de más de 2',R(x[x.dif.abs()<=2],'b365'),'| nflverse',R(x[x.dif.abs()<=2],'total_line'))
for s,g in x.groupby('season'): print('   ',s,'Bet365',R(g,'b365'),'| nflverse',R(g,'total_line'))
Q=A[A.f2.notna()&A.f1.notna()].copy(); Q['med']=(Q.ap+Q.ci)/2; print('solo los 21 estadios del aviso:',len(Q))
S1=Q[['f2','f1','r0']].max(axis=1)>=10; dos=(Q.f2>=10)&(Q.f1>=10)
for n,k in(('−2 ≥10 (primer aviso a 48 h, sin mirar después)',Q.f2>=10),('−2 <10 y −1 ≥10 (salta a 24 h)',(Q.f2<10)&(Q.f1>=10)),('−2 y −1 <10, día 0 ≥10 (salta el mismo día)',(Q.f2<10)&(Q.f1<10)&(Q.r0>=10)),('−2 ≥10 pero −1 <10 (se deshace)',(Q.f2>=10)&(Q.f1<10)),('−2 y −1 ≥10 (confirmado)',dos),('todos los avisos de ahora',S1),('−2 y −1 y 0',dos&(Q.r0>=10)),('media de −2 y −1 ≥10',(Q.f2+Q.f1)/2>=10),('media de −2 y −1 ≥11',(Q.f2+Q.f1)/2>=11),('media de −2 y −1 ≥9',(Q.f2+Q.f1)/2>=9),('−1 ≥10',Q.f1>=10),('−1 ≥11',Q.f1>=11),('−1 ≥12',Q.f1>=12)):
    x=Q[k]; print(f'  {n:50s} cierre {R(x,"total_line")} | medio {R(x[x.med.notna()],"med")} | apertura {R(x[x.ap.notna()],"ap")} | real≥10 {(x.era>=10).mean():.0%} | +3 {((x.total<x.total_line+3).sum()/(x.total!=x.total_line+3).sum()):.1%} +5 {((x.total<x.total_line+5).sum()/(x.total!=x.total_line+5).sum()):.1%}')
# predicción de viento real: ¿la última previsión basta? (el pasado no añade)
y=Q[Q.era.notna()]; X=np.c_[np.ones(len(y)),y.f1,y.f2]; b=np.linalg.lstsq(X,y.era.values,rcond=None)[0]; print('viento real ≈',b.round(2),'(cte, −1, −2)'); 
z=(Q.total-Q.total_line).values; X=np.c_[np.ones(len(Q)),Q.f1,Q.f2]; I=np.linalg.inv(X.T@X); b=I@X.T@z; e=z-X@b; print('puntos − cierre ~ −1, −2:',b.round(2),'z',(b/np.sqrt(np.diag(I)*e.var())).round(2)); m=(Q.f1+Q.f2)/2; print('  por mph de la media',np.polyfit(m,z,1).round(3))
# control histórico independiente (2006-23): el medido sólo o los dos (ERA5 y medido) como «confirmación»
H=A[(A.season<=2023)&A.wind.notna()&A.era.notna()]
for n,k in(('medido y ERA5 ≥10',(H.wind>=10)&(H.era>=10)),('solo uno ≥10',(H.wind>=10)^(H.era>=10)),('ninguno',(H.wind<10)&(H.era<10))): x=H[k]; print('  2006-23',n,R(x,'total_line'),'| ≤2015',R(x[x.season<=2015],'total_line'),'| 2016-23',R(x[x.season>2015],'total_line'))
