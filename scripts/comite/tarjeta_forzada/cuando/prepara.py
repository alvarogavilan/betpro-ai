"""Tabla jugador-partido de las seis ligas, solo con pasado. Uso: prepara.py <dir tm> <dir salida>"""
import sys,numpy as np,pandas as pd
P,O=sys.argv[1],sys.argv[2]; LG=['ES1','GB1','IT1','L1','PO1','BE1']; UE=['CL','CLQ','EL','ELQ','UCOL','ECLQ']; COPA=['CDR','CIT','DFB','FAC']
DERBI=[(418,13),(131,714),(621,681),(150,368),(1049,3368),(418,131),(940,897),(3709,1244),(2448,2497),(621,1108),(681,1108),(1533,681),(11,148),(31,29),(281,985),(31,985),(762,289),(631,11),(631,148),(379,148),(405,984),(543,984),(180,989),(873,1237),(931,631),(1148,931),(399,985),(703,1003),(1123,677),(5,46),(12,398),(506,416),(252,1038),(506,46),(276,862),(800,19),(16,33),(27,16),(41,86),(3,18),(42,23),(44,89),(3,15),(27,4),(4,65),(3,38),(24,39),(35,41),(294,336),(294,720),(336,720),(1075,2420),(2503,720),(982,1301),(58,2282),(58,3057),(2282,520),(157,2282),(1096,41274),(1096,566),(1184,475),(58,3948),(3057,172),(601,3508)]; DE={frozenset(x) for x in DERBI}
GG=pd.read_csv(P+'/games.csv.gz',usecols=['game_id','competition_id','season','round','date','home_club_id','away_club_id','home_club_goals','away_club_goals','referee','competition_type'],parse_dates=['date'])
G=GG[GG.competition_id.isin(LG)].sort_values(['date','game_id']).reset_index(drop=True); G['jor']=G['round'].str.extract(r'(\d+)')[0].astype(float)
ev=pd.read_csv(P+'/game_events.csv.gz',usecols=['game_id','minute','type','club_id','player_id','description','player_in_id']); ev=ev[ev.game_id.isin(G.game_id)]
ca=ev[ev.type=='Cards']; ca=ca.assign(am=ca.description.str.contains('Yellow',na=False),seg=ca.description.str.contains('Second',na=False),roja=ca.description.str.contains('Red card',na=False))
# Elo, árbitro, nivel de liga, tarjetas del equipo y provocadas: siempre antes de actualizar; los partidos del mismo día no se ven entre sí
yel=ca[ca.am|ca.seg].groupby(['game_id','club_id']).size().to_dict(); E,R,L,T,V={}, {}, {}, {}, {}; r=[]; cola=[]; dia=None
def pon():
    for g in cola:
        a,b=E.get(g.home_club_id,1500.),E.get(g.away_club_id,1500.); s=1 if g.home_club_goals>g.away_club_goals else .5 if g.home_club_goals==g.away_club_goals else 0; d=20*(s-1/(1+10**(-(a+65-b)/400))); E[g.home_club_id]=a+d; E[g.away_club_id]=b-d
        yh,ya=yel.get((g.game_id,g.home_club_id),0),yel.get((g.game_id,g.away_club_id),0); n=yh+ya; mu=L.get(g.competition_id,4.4)
        x=R.setdefault((g.competition_id,g.referee),[0,0]); x[0]+=n; x[1]+=mu
        for d_,k,v in((T,g.home_club_id,yh),(T,g.away_club_id,ya),(V,g.home_club_id,ya),(V,g.away_club_id,yh)): d_[k]=.94*d_.get(k,1.)+.06*v/(mu/2)
        L[g.competition_id]=.995*mu+.005*n
    cola.clear()
for g in G.itertuples():
    if g.date!=dia: pon(); dia=g.date
    x=R.get((g.competition_id,g.referee),[0,0]); mu=L.get(g.competition_id,4.4); c,b=g.home_club_id,g.away_club_id
    r.append((E.get(c,1500.),E.get(b,1500.),np.log((x[0]+40)/(x[1]+40)),np.log(mu/4.4),T.get(c,1.),T.get(b,1.),V.get(c,1.),V.get(b,1.))); cola.append(g)
G[['eh','ea','arb','niv','th','ta','vh','va']]=r; G['derbi']=[int(frozenset((a,b)) in DE) for a,b in zip(G.home_club_id,G.away_club_id)]
b=['game_id','competition_id','season','date','jor','arb','niv','derbi','referee']; f=lambda h:G.rename(columns=dict(zip(['home_club_id','away_club_id','eh','ea','th','va'] if h else ['away_club_id','home_club_id','ea','eh','ta','vh'],['club','riv','el','er','tar','prov'])))[b+['club','riv','el','er','tar','prov']].assign(casa=int(h))
X=pd.concat([f(True),f(False)]).sort_values(['date','game_id']).reset_index(drop=True); q=np.zeros((len(X),4))
for _,z in X.groupby(['competition_id','season']):
    el=dict(z.drop_duplicates('club')[['club','el']].values)
    for d,w in z.groupby('date'):
        for c,e in zip(w.club,w.el): el[c]=e
        v={c:k for k,(c,_) in enumerate(sorted(el.items(),key=lambda t:-t[1]))}; n=len(v)
        for i,c,o in zip(w.index,w.club,w.riv): q[i]=v[c],v[c]/n,v[o],v[o]/n
X[['mrk','mq','rk','q']]=q; X=X.sort_values(['club','season','date']).reset_index(drop=True); g=X.groupby(['club','competition_id','season'])
for n in(1,2): X[f'rk{n}'],X[f'q{n}'],X[f'd{n}'],X[f'f{n}'],X[f'j{n}']=g.rk.shift(-n),g.q.shift(-n),g.derbi.shift(-n),g.date.shift(-n),g.jor.shift(-n)
# calendario de todas las competiciones: Europa cerca del que se perdería, final o semifinal, parón
W=GG[GG.competition_type!='national_team_competition']; W=pd.concat([W[['date','home_club_id','competition_id','round']].rename(columns={'home_club_id':'club'}),W[['date','away_club_id','competition_id','round']].rename(columns={'away_club_id':'club'})]).sort_values('date'); W['fin']=W.competition_id.isin(UE+COPA)&W['round'].fillna('').str.lower().str.replace('-',' ').str.contains(r'^(?:final|semi)',regex=True); W['ue']=W.competition_id.isin(UE)
D={c:(z.date.values,z.ue.values,z.fin.values) for c,z in W.groupby('club')}; o=[]
for c,f0,f1 in zip(X.club,X.date.values,X.f1.values):
    if np.isnat(f1): o.append((0,0,np.nan)); continue
    d,u,k=D[c]; dd=(d-f1)/np.timedelta64(1,'D'); s=dd[dd>0]; o.append((int((u&(abs(dd)<=4)&(d>f0)).any()),int((k&(dd>0)&(dd<=10)).any()),s.min() if len(s) else 999))
X[['eur','fin','paron']]=o
# jugadores
A=pd.read_csv(P+'/appearances.csv.gz',usecols=['game_id','player_id','player_club_id','date','competition_id','yellow_cards','red_cards','minutes_played'],parse_dates=['date']).sort_values(['player_id','date']).reset_index(drop=True)
A['y']=(A.yellow_cards>0).astype(int); c=A.groupby('player_id'); m0=A.y.sum()/A.minutes_played.sum(); A['py'],A['pm']=c.y.cumsum()-A.y,c.minutes_played.cumsum()-A.minutes_played
s=A.player_id.values; ry=np.zeros(len(A)); rm=np.zeros(len(A)); a=b_=0.; yv,mv=A.y.values,A.minutes_played.values
for i in range(len(A)):
    if i==0 or s[i]!=s[i-1]: a=b_=0.
    ry[i],rm[i]=a,b_; a=.93*a+yv[i]; b_=.93*b_+mv[i]
A['ry'],A['rm']=ry,rm; A=A[A.competition_id.isin(LG)]
ps=pd.read_csv(P+'/game_lineups.csv.gz',usecols=['game_id','player_id','type','position','team_captain']); ps=ps[ps.game_id.isin(G.game_id)].drop_duplicates(['game_id','player_id']); moda=ps.groupby(['player_id','position']).size().reset_index(name='n').sort_values('n').drop_duplicates('player_id',keep='last').set_index('player_id').position
A=A.merge(ps,on=['game_id','player_id'],how='left'); A['position']=A.position.fillna(A.player_id.map(moda)); pl=pd.read_csv(P+'/players.csv.gz',usecols=['player_id','date_of_birth','sub_position'],parse_dates=['date_of_birth']).set_index('player_id'); A['position']=A.position.fillna(A.player_id.map(pl.sub_position)); A['edad']=((A.date-A.player_id.map(pl.date_of_birth)).dt.days/365.25).fillna(26).clip(16,42)
su=ev[ev.type=='Substitutions']; ent=su.dropna(subset=['player_in_id']).drop_duplicates(['game_id','player_in_id']).set_index(['game_id','player_in_id']).minute; sal=su.drop_duplicates(['game_id','player_id']).set_index(['game_id','player_id']).minute; k=pd.MultiIndex.from_arrays([A.game_id,A.player_id]); A['ent'],A['sal']=ent.reindex(k).values,sal.reindex(k).values
am=ca[ca.am&~ca.seg].drop_duplicates(['game_id','player_id']).set_index(['game_id','player_id']); A['ymin'],A['mot']=am.minute.reindex(k).values,am.description.reindex(k).values; ro=ca[ca.seg|ca.roja].drop_duplicates(['game_id','player_id']).set_index(['game_id','player_id']); A['rmin'],A['rdir']=ro.minute.reindex(k).values,ro.roja.reindex(k).values
A['tit']=np.where(A.type.notna(),A.type=='starting_lineup',A.ent.isna()).astype(int); A['y']=((A.yellow_cards>0)|A.ymin.notna()).astype(int); A.loc[(A.sal<A.ymin),'y']=0; A.loc[(A.sal<A.ymin),'ymin']=np.nan
A['season']=A.game_id.map(G.set_index('game_id').season); A=A.sort_values(['player_id','date']); A['simple']=((A.yellow_cards==1)&(A.red_cards==0)).astype(int); A['lleva']=A.groupby(['player_id','competition_id','season']).simple.cumsum()-A.simple
A['ac']=((A.tit==1)&A.sal.isna()&A.rmin.isna()).astype(int); c=A.groupby('player_id'); A['ag']=(c.ac.cumsum()-A.ac+3)/(c.tit.cumsum()-A.tit+5)
P7={'Goalkeeper':'POR','Centre-Back':'CEN','Sweeper':'CEN','Defender':'CEN','Right-Back':'LAT','Left-Back':'LAT','Defensive Midfield':'MCD','Central Midfield':'MC','midfield':'MC','Midfield':'MC','Left Midfield':'EXT','Right Midfield':'EXT','Attacking Midfield':'EXT','Left Winger':'EXT','Right Winger':'EXT','Second Striker':'DEL','Centre-Forward':'DEL','Attack':'DEL'}
A['pos']=A.position.map(P7).fillna('MC'); h=A[A.season<=2018]; mp=h.groupby('pos').y.sum()/h.groupby('pos').minutes_played.sum(); mp=A.pos.map({**mp}); A['tasa']=np.log((A.py+900*mp)/(A.pm+900)*90); A['rec']=np.log((A.ry+450*np.exp(A.tasa)/90)/(A.rm+450)*90)-A.tasa
A['cap']=A.team_captain.fillna(0).astype(int); A=A.drop(columns=['competition_id','date','season','type','position','team_captain','py','pm','ry','rm']).merge(X,left_on=['game_id','player_club_id'],right_on=['game_id','club'])
for v in A.select_dtypes('float64'): A[v]=A[v].astype('float32')
A.to_pickle(O+'/J.pkl'); go=ev[ev.type=='Goals'][['game_id','club_id','minute']]; go.to_pickle(O+'/goles.pkl'); ca[['game_id','club_id','minute','am','seg','roja']].to_pickle(O+'/tarjetas.pkl'); su[['game_id','club_id','minute']].to_pickle(O+'/cambios.pkl'); X.to_pickle(O+'/X.pkl')
print('filas',len(A),'titulares',int(A.tit.sum()),'por partido',A.tit.sum()/G.shape[0],'amarilla titulares',A[A.tit==1].y.mean(),'sin minuto',((A.y==1)&~(A.ymin>0)).sum()); print(A.isna().mean()[lambda s:s>0])
# umbral de sanción: ¿falta al siguiente partido de liga tras su amarilla nº k?
jug=set(zip(A.game_id,A.player_id)); X['sigid']=X.groupby(['club','competition_id','season']).game_id.shift(-1); B=A[(A.simple==1)].merge(X[['game_id','club','sigid']],on=['game_id','club']); B=B[B.sigid.notna()]; B['falta']=[(int(s),p) not in jug for s,p in zip(B.sigid,B.player_id)]; B['k']=B.lleva+1
B.loc[(B.competition_id=='GB1')&(B.jor>19),'competition_id']='GB1 j>19'; print((B.pivot_table(index='competition_id',columns='k',values='falta')*100).round(0).to_string()); print(B.pivot_table(index='competition_id',columns='k',values='falta',aggfunc='size').to_string()); Z=B[B.k.isin([5,9,10])]; print((Z.pivot_table(index=['competition_id','k'],columns='season',values='falta')*100).round(0).to_string())
