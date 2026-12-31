"""Uso: tabla.py <dir tm> <salida.pkl> <liga,liga…> <desde> <hasta>  → tabla de actuaciones con calendario, umbral y minutos. Misma definición que estudio.py."""
import sys,numpy as np,pandas as pd
sys.path.insert(0,__file__.rsplit('/',1)[0]); from umbrales import regla
P,OUT,LG,S0,S1=sys.argv[1],sys.argv[2],sys.argv[3].split(','),int(sys.argv[4]),int(sys.argv[5])
G=pd.read_csv(P+'/games.csv.gz',usecols=['game_id','competition_id','season','round','date','home_club_id','away_club_id','home_club_goals','away_club_goals']); G=G[G.competition_id.isin(LG)].sort_values(['date','game_id']); G['jor']=G['round'].str.extract(r'(\d+)')[0].astype(float)
E={}; r=[]
for g in G.itertuples():
    a,b=E.get(g.home_club_id,1500.),E.get(g.away_club_id,1500.); r.append((a,b)); s=1 if g.home_club_goals>g.away_club_goals else .5 if g.home_club_goals==g.away_club_goals else 0; d=20*(s-1/(1+10**(-(a+65-b)/400))); E[g.home_club_id]=a+d; E[g.away_club_id]=b-d
G[['eh','ea']]=r; X=pd.concat([G.rename(columns={'home_club_id':'club','away_club_id':'riv','eh':'el','ea':'er'}).assign(casa=1),G.rename(columns={'away_club_id':'club','home_club_id':'riv','ea':'el','eh':'er'}).assign(casa=0)])[['game_id','competition_id','season','date','jor','club','riv','el','er','casa']]
X=X.sort_values('date'); cl=[]
for (c,s),z in X.groupby(['competition_id','season']):
    u={}; o={}; el=dict(z.drop_duplicates('club')[['club','el']].values)
    for w in z.itertuples(): el[w.club]=w.el; v=sorted(el.values(),reverse=True); k=v.index(el[w.riv]) if el[w.riv] in v else 99; o[w.Index,w.casa]=k/len(v),k
    cl+=[(i,h,k,q) for (i,h),(q,k) in o.items()]
C=pd.DataFrame(cl,columns=['ix','casa','rk','q']).set_index(['ix','casa']); X['rk'],X['q']=C.rk.reindex(zip(X.index,X.casa)).values,C.q.reindex(zip(X.index,X.casa)).values
X['d']=pd.to_datetime(X.date); X=X.sort_values(['club','competition_id','season','date','game_id']).reset_index(drop=True); X['o']=X.groupby(['club','competition_id','season']).cumcount()
sal=[]                                              # partido que se pierde (L) y el de después (L+1)
for (cb,c,s),z in X.groupby(['club','competition_id','season'],sort=False):
    dm=regla(c,s)[1]; ds=z.d.values; rk,q=z.rk.values,z.q.values; n=len(z)
    for i in range(n):
        L=next((j for j in range(i+1,n) if (ds[j]-ds[i])/np.timedelta64(1,'D')>=max(dm,1)),n); sal.append((z.index[i],rk[L] if L<n else np.nan,q[L] if L<n else np.nan,rk[L+1] if L+1<n else np.nan,q[L+1] if L+1<n else np.nan,z.game_id.values[L] if L<n else -1))
S=pd.DataFrame(sal,columns=['ix','rk1','q1','rk2','q2','perd']).set_index('ix'); X=X.join(S)
A=pd.read_csv(P+'/appearances.csv.gz',usecols=['game_id','player_id','player_club_id','yellow_cards','red_cards','minutes_played']); A=A[A.game_id.isin(G.game_id)]
V=pd.read_csv(P+'/game_events.csv.gz',usecols=['type','description','game_id','player_id','player_in_id','club_id','minute']); V=V[V.game_id.isin(G.game_id)]
if not len(A):                                       # ligas nuevas: se rehace con alineaciones, cambios y tarjetas
    l=pd.read_csv(P+'/game_lineups.csv.gz',usecols=['game_id','player_id','club_id','type']); l=l[l.game_id.isin(G.game_id)].drop_duplicates(['game_id','player_id']); sb=V[V.type=='Substitutions']; out=sb.drop_duplicates(['game_id','player_id']).set_index(['game_id','player_id']).minute; inn=sb.dropna(subset=['player_in_id']).drop_duplicates(['game_id','player_in_id']); inn=pd.Series(inn.minute.values,index=pd.MultiIndex.from_arrays([inn.game_id,inn.player_in_id.astype(int)])); cd=V[V.type=='Cards']; ds=cd.description.fillna(''); ro=cd[ds.str.contains('Second|Red')].drop_duplicates(['game_id','player_id']).set_index(['game_id','player_id']).minute; ye=cd[ds.str.contains('ellow')&~ds.str.contains('Second')].drop_duplicates(['game_id','player_id']).set_index(['game_id','player_id']).minute
    k=pd.MultiIndex.from_arrays([l.game_id,l.player_id]); ini=np.where(l.type=='starting_lineup',0,inn.reindex(k).values); fin=np.fmin(np.fmin(out.reindex(k).values,ro.reindex(k).values),90); l['minutes_played']=np.where(np.isnan(ini),0,np.clip(fin,0,90)-ini); l['yellow_cards']=ye.reindex(k).notna().astype(int).values; l['red_cards']=ro.reindex(k).notna().astype(int).values
    A=l[(l.minutes_played>0)|(l.yellow_cards>0)].rename(columns={'club_id':'player_club_id'}).drop(columns='type')
A=A.merge(X,left_on=['game_id','player_club_id'],right_on=['game_id','club']); A['am']=((A.yellow_cards==1)&(A.red_cards==0)).astype(int); A['y']=(A.yellow_cards>0).astype(int); A=A.sort_values(['player_id','date'])
A['lleva']=A.groupby(['player_id','competition_id','season']).am.cumsum()-A.am; c=A.groupby('player_id'); py,pm=c.y.cumsum()-A.y,c.minutes_played.cumsum()-A.minutes_played; m0=A.y.sum()/A.minutes_played.sum(); A['tasa']=np.log((py+900*m0)/(pm+900))
K=V[(V.type=='Cards')&V.description.str.contains('ellow',na=False)&~V.description.str.contains('Second',na=False)].drop_duplicates(['game_id','player_id']); A=A.merge(K[['game_id','player_id','minute','description']],on=['game_id','player_id'],how='left'); A['nof']=A.description.str.extract(r'^(\d+)\.')[0].astype(float)
A=A[A.season.between(S0,S1)].copy()
# a una de la sanción
tr={(c,s):regla(c,s) for c,s in A[['competition_id','season']].drop_duplicates().values}
A['lim']=[tr[k][2] for k in zip(A.competition_id,A.season)]; A['ap']=[l==tr[c,s][0][0]-1 for c,s,l in zip(A.competition_id,A.season,A.lleva)]; A['ap2']=[(l+1) in tr[c,s][0][1:] for c,s,l in zip(A.competition_id,A.season,A.lleva)]; A['um']=[tr[k][0][0] for k in zip(A.competition_id,A.season)]
fr=(A.competition_id=='FR1')&(A.season<2025)
if fr.any():                                         # Francia hasta 2024: 3 en 10 partidos; el contador vuelve a cero al sancionar
    z=A[fr].sort_values(['player_id','club','season','o']); v={}
    for (p,cb,s),w in z.groupby(['player_id','club','season'],sort=False):
        pe=[]
        for i,o,am in zip(w.index,w.o,w.am):
            pe=[t for t in pe if t>o-10]; v[i]=len(pe)
            if am: pe.append(o); pe=[] if len(pe)>=3 else pe
    v=pd.Series(v); A.loc[v.index,'ap']=v==2; A.loc[v.index,'ap2']=False
dk=(A.competition_id=='DK1')&(A.season>=2022); A.loc[dk,'ap']=A.lleva[dk].isin([3,4])
A['tarde']=((A.y==1)&(A.minute>=70)).astype(int); A['t80']=((A.y==1)&(A.minute>=80)).astype(int)
sq=A.nof.notna(); A['ok']=np.where(sq,A.nof==A.lleva+1,np.nan)
print('amarillas',int(A.y.sum()),'| cuenta propia = «N. Yellow card» por liga:',(A[sq].groupby('competition_id').ok.mean()*100).round(1).to_dict(),'| solo en 1.er ciclo, a una de la sanción:',round((A[sq&A.ap].ok.astype(float)).mean()*100,1))
A=A[(A.minutes_played>=45)&A.q2.notna()].drop(columns=['description','d','riv','player_club_id']); A.to_pickle(OUT); print('filas',len(A),A.groupby('competition_id').size().to_dict())
