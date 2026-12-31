"""Uso: estudio.py <dir tm>"""
import sys,numpy as np,pandas as pd
from sklearn.linear_model import LogisticRegression
P=sys.argv[1]; LG=['ES1','GB1','IT1','L1','PO1','BE1']; G=pd.read_csv(P+'/games.csv.gz',usecols=['game_id','competition_id','season','round','date','home_club_id','away_club_id','home_club_goals','away_club_goals']); G=G[G.competition_id.isin(LG)].sort_values(['date','game_id']); G['jor']=G['round'].str.extract(r'(\d+)')[0].astype(float)
E={}; r=[]
for g in G.itertuples():
    a,b=E.get(g.home_club_id,1500.),E.get(g.away_club_id,1500.); r.append((a,b)); s=1 if g.home_club_goals>g.away_club_goals else .5 if g.home_club_goals==g.away_club_goals else 0; d=20*(s-1/(1+10**(-(a+65-b)/400))); E[g.home_club_id]=a+d; E[g.away_club_id]=b-d
G[['eh','ea']]=r; X=pd.concat([G.rename(columns={'home_club_id':'club','away_club_id':'riv','eh':'el','ea':'er'}).assign(casa=1),G.rename(columns={'away_club_id':'club','home_club_id':'riv','ea':'el','eh':'er'}).assign(casa=0)])[['game_id','competition_id','season','date','jor','club','riv','el','er','casa']]
# clase del rival entre los equipos de su liga y temporada, con el Elo que llevaba en ese partido
X=X.sort_values('date'); cl=[]
for (c,s),z in X.groupby(['competition_id','season']):
    u={}; o={}
    for w in z.itertuples(): u[w.club]=w.el
    el=dict(z.drop_duplicates('club')[['club','el']].values)
    for w in z.itertuples(): el[w.club]=w.el; v=sorted(el.values(),reverse=True); k=v.index(el[w.riv])if el[w.riv] in v else 99; o[w.Index,w.casa]=k/len(v),k
    cl+= [(i,h,k,q) for (i,h),(q,k) in o.items()]
C=pd.DataFrame(cl,columns=['ix','casa','rk','q']).set_index(['ix','casa']); X['rk'],X['q']=C.rk.reindex(zip(X.index,X.casa)).values,C.q.reindex(zip(X.index,X.casa)).values
X=X.sort_values(['club','season','date']); g=X.groupby(['club','competition_id','season'])
for n in(1,2): X[f'rk{n}'],X[f'q{n}']=g.rk.shift(-n),g.q.shift(-n)
A=pd.read_csv(P+'/appearances.csv.gz',usecols=['game_id','player_id','player_club_id','competition_id','yellow_cards','red_cards','minutes_played']); A=A[A.competition_id.isin(LG)].merge(X.drop(columns='competition_id'),left_on=['game_id','player_club_id'],right_on=['game_id','club']); A['am']=((A.yellow_cards==1)&(A.red_cards==0)).astype(int); A['y']=(A.yellow_cards>0).astype(int); A=A.sort_values(['player_id','date'])
A['lleva']=A.groupby(['player_id','competition_id','season']).am.cumsum()-A.am; c=A.groupby('player_id'); py,pm=c.y.cumsum()-A.y,c.minutes_played.cumsum()-A.minutes_played; m0=A.y.sum()/A.minutes_played.sum(); A['tasa']=np.log((py+900*m0)/(pm+900))
V=pd.read_csv(P+'/game_events.csv.gz',usecols=['type','description','game_id','player_id','minute']); V=V[(V.type=='Cards')&V.description.str.contains('ellow',na=False)&~V.description.str.contains('Second',na=False)].drop_duplicates(['game_id','player_id']); A=A.merge(V[['game_id','player_id','minute','description']],on=['game_id','player_id'],how='left')
n=A.description.str.extract(r'^(\d+)\.')[0].astype(float); k=n.notna(); print('amarillas',int(A.y.sum()),'· mi cuenta coincide con la de la web:',round((n[k]==A.lleva[k]+1).mean(),3)); A['tarde']=(A.y==1)&(A.minute>=70); A['rara']=(A.y==1)&A.description.str.contains('Time wasting|Dissent|Unsporting|ntentional|delay',na=False)
A=A[(A.minutes_played>=45)&A.q2.notna()&~((A.competition_id=='GB1')&(A.jor>19))].copy(); D=pd.concat([A[['tasa','casa','jor']],((A.el-A.er)/100).rename('dif'),(A.minutes_played/90).rename('mi'),pd.get_dummies(A.competition_id,dtype=float),pd.get_dummies(A.season,prefix='s',dtype=float),*[(A.lleva==j).astype(float).rename(f'l{j}') for j in range(1,10)]],axis=1).fillna(0)
for v in('y','tarde','rara'): m=LogisticRegression(C=10,max_iter=400).fit(D,A[v]); A['e_'+v]=m.predict_proba(D)[:,1]
gr,fa=lambda n:A[f'rk{n}']<4,lambda n:A[f'q{n}']>=.5
F={'G1 siguiente fácil, después grande':fa(1)&gr(2),'G2 siguiente grande':gr(1),'siguiente fácil y después no grande':fa(1)&~gr(2)}
def co(k,v='y'): a=A[k]; e=a['e_'+v].sum(); return f'{a[v].sum()/e:.2f} (z {(a[v].sum()-e)/np.sqrt((a["e_"+v]*(1-a["e_"+v])).sum()):+.1f}, n {len(a)}, {a[v].mean()*100:.1f} %)'
print('filas',len(A),'tasa media',round(A.y.mean(),3))
for nom,f in F.items():
    print('\n###',nom)
    for t,l in(('LLEVA 4',A.lleva==4),('control 2',A.lleva==2),('control 3',A.lleva==3),('control 5-7',A.lleva.between(5,7))): print(f'  {t:12s} todas {co(f&l)} | min ≥70 {co(f&l,"tarde")} | rara {co(f&l,"rara")}')
f=F['G1 siguiente fácil, después grande']&(A.lleva==4); print('\nG1 por liga',{l:co(f&(A.competition_id==l)) for l in LG}); print('G1 por época',{p:co(f&A.season.between(*p)) for p in((2012,2016),(2017,2020),(2021,2025))}); top=A.el>=A.groupby(['competition_id','season']).el.transform(lambda s:s.quantile(.8)); print('G1 en equipos grandes',co(f&top),'| resto',co(f&~top)); r=np.exp(A.tasa)*90; print('G1 jugadores de muchas tarjetas (≥0,25)',co(f&(r>=.25))); print('G1 y jornadas 10-30',co(f&A.jor.between(10,30)))
A.to_pickle(P+'/A.pkl')
