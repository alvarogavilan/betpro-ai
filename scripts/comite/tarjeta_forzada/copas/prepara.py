"""Tabla jugador-partido de copas. Uso: prepara.py <dir tm> <salida.pkl>"""
import sys,itertools,numpy as np,pandas as pd
from collections import defaultdict
P,S=sys.argv[1:3]; PRI,PRE=['CL','EL','UCOL'],['CLQ','ELQ','ECLQ']; C=PRI+PRE+['CIT','FAC','CGB','NLP','UKRP','CDR','FIWC','AFCN']
G=pd.read_csv(P+'/games.csv.gz',usecols=['game_id','competition_id','competition_type','season','round','date','home_club_id','away_club_id','home_club_goals','away_club_goals'],low_memory=False).sort_values(['date','game_id'])
E={}; r=[]
def ini(g): return 1500. if g.competition_type=='domestic_league' or g.competition_id in PRI or g.competition_type=='national_team_competition' else 1350. if g.competition_id in PRE else 1300.
for g in G.itertuples():
    a,b=E.get(g.home_club_id,ini(g)),E.get(g.away_club_id,ini(g)); r.append((a,b)); s=1 if g.home_club_goals>g.away_club_goals else .5 if g.home_club_goals==g.away_club_goals else 0; d=25*(s-1/(1+10**(-(a+65-b)/400))); E[g.home_club_id]=a+d; E[g.away_club_id]=b-d
G[['eh','ea']]=r; G=G[G.competition_id.isin(C)&~((G.competition_id=='FAC')&(G.season<2018))]; ids=set(G.game_id)
V=pd.concat([c[c.game_id.isin(ids)] for c in pd.read_csv(P+'/game_events.csv.gz',usecols=['game_id','minute','type','club_id','player_id','player_in_id','description'],chunksize=400000)])
Lu=pd.concat([c[c.game_id.isin(ids)] for c in pd.read_csv(P+'/game_lineups.csv.gz',usecols=['game_id','player_id','club_id','type','position','team_captain'],chunksize=600000)]).drop_duplicates(['game_id','player_id'])
A=pd.read_csv(P+'/appearances.csv.gz',usecols=['game_id','player_id','player_club_id','date','yellow_cards','minutes_played'])
sb=V[V.type=='Substitutions']; ent=dict(zip(zip(sb.game_id,sb.player_in_id.fillna(-1).astype(int)),sb.minute)); sal=dict(zip(zip(sb.game_id,sb.player_id.fillna(-1).astype(int)),sb.minute)); ca=V[V.type=='Cards']
seg=ca[ca.description.str.contains('Second|Red',na=False)]; ama=ca[~ca.description.str.contains('Second|Red',na=False)].drop_duplicates(['game_id','player_id'])
for i,p,m in seg[['game_id','player_id','minute']].values: sal[i,int(p)]=min(sal.get((i,int(p)),999),m if m>0 else 999)
sucio=set(ca[ca.minute<0].game_id)|set(sb[sb.minute<0].game_id); go=defaultdict(list)
g1=V[V.type=='Goals']; [go[i].append((m,c)) for i,m,c in g1[['game_id','minute','club_id']].values]
# jugadores que pisaron el campo
x=Lu[['game_id','player_id','club_id','type','position','team_captain']]; falta=ids-set(Lu.game_id); y=A[A.game_id.isin(falta)].rename(columns={'player_club_id':'club_id'})[['game_id','player_id','club_id']]; y['type']=['substitutes' if (a,b) in ent else 'starting_lineup' for a,b in zip(y.game_id,y.player_id)]; J=pd.concat([x,y]); J['tit']=J.type.eq('starting_lineup')
k=list(zip(J.game_id,J.player_id)); J['ini']=[0 if t else ent.get(q,np.nan) for q,t in zip(k,J.tit)]; J=J[J.ini.notna()]; k=list(zip(J.game_id,J.player_id)); J['fin']=[sal.get(q,999) for q in k]
am={(a,int(b)):m for a,b,m in ama[['game_id','player_id','minute']].values}; doble={(a,int(b)) for a,b in seg[['game_id','player_id']].values}; J['mam']=[am.get(q,np.nan) for q in k]
T=pd.concat([G.rename(columns={'home_club_id':'club','away_club_id':'riv','eh':'el','ea':'er','home_club_goals':'gf','away_club_goals':'gc'}).assign(casa=1),G.rename(columns={'away_club_id':'club','home_club_id':'riv','ea':'el','eh':'er','away_club_goals':'gf','home_club_goals':'gc'}).assign(casa=0)]).sort_values(['date','game_id']).reset_index(drop=True)
T['rd']=T['round'].str.lower(); T['ida'],T['vta']=T.rd.str.contains('1st leg').astype(int),T.rd.str.contains('2nd leg').astype(int); T['gru']=T.rd.str.contains('group').astype(int); T['orden']=T.groupby(['club','competition_id','season','gru']).cumcount()+1; T['qf']=T.rd.str.contains('quarter').astype(int); T['sf']=(T.rd.str.contains('semi|final')&~T.rd.str.contains('quarter')).astype(int)
f1=T[T.ida==1].drop_duplicates(['competition_id','season','club','riv'],keep='last').set_index(['competition_id','season','club','riv']); q=list(zip(T.competition_id,T.season,T.club,T.riv)); d1=(f1.gf-f1.gc).to_dict(); T['agg0']=[d1.get(z,np.nan) if v else 0. for z,v in zip(q,T.vta)]
for m in(70,80):
    T[f'm{m}']=[sum((1 if c==cl else -1) for t,c in go[i] if 0<=t<m) for i,cl in zip(T.game_id,T.club)]
    # control: con todos los goles, cuadra con el resultado
T['okg']=[sum((1 if c==cl else -1) for t,c in go[i] if t<=90 or True)==gf-gc for i,cl,gf,gc in zip(T.game_id,T.club,T.gf,T.gc)]; print('marcador reconstruido bien',round(T.okg.mean(),3))
# grupos de 4 y liguilla de 8
for c in('dentro0','dentro70','dentro80','fuera70','fuera80'): T[c]=0
T['ult']=0; T['pen']=0; pos={}
def pts(d): return 3 if d>0 else 1 if d==0 else 0
def escen(P0,me,part):  # part: lista de (a,b,None o resultado)
    libres=[p for p in part if p[2] is None]; dn=fu=True
    for w in itertools.product((1,0,-1),repeat=len(libres)):
        Q=dict(P0); it=iter(w)
        for a,b,v in part: v=next(it) if v is None else v; Q[a]=Q.get(a,0)+pts(v); Q[b]=Q.get(b,0)+pts(-v)
        o=[Q[t] for t in Q if t!=me]; dn&=sum(v>=Q[me] for v in o)<=1; fu&=sum(v>Q[me] for v in o)>=2
        if not dn and not fu: break
    return dn,fu
H=T[(T.gru==1)&(T.casa==1)]; res={}
for (c,s,rd),z in H[~H.rd.eq('group stage')&~H.competition_id.isin(['FIWC','AFCN'])].groupby(['competition_id','season','rd']):
    if len(z)!=12: continue
    z=z.sort_values('date'); jor=z.orden.values; E0=list(z.itertuples())
    for J1 in(5,6):
        an=[e for e in E0 if e.orden<J1]; hoy=[e for e in E0 if e.orden==J1]; sig=[e for e in E0 if e.orden>J1]; P0={t:0 for t in z.club}
        if len(hoy)!=2: continue
        for e in an: P0[e.club]+=pts(e.gf-e.gc); P0[e.riv]+=pts(e.gc-e.gf)
        for e in hoy:
            ot=[(o.club,o.riv,None) for o in hoy if o.game_id!=e.game_id]+[(o.club,o.riv,None) for o in sig]
            for me in(e.club,e.riv):
                r0=escen(P0,me,ot+[(e.club,e.riv,None)]); o={'pen':int(J1==5),'ult':int(J1==6),'dentro0':r0[0]}
                for m in(70,80): v=getattr(e,f'm{m}'); a=escen(P0,me,ot+[(e.club,e.riv,int(np.sign(v)))]); o[f'dentro{m}'],o[f'fuera{m}']=a
                res[e.game_id,me]=o
T['pp']=np.where(T.gf>T.gc,3,np.where(T.gf==T.gc,1,0)); T['ptos']=T[T.gru==1].groupby(['club','competition_id','season']).pp.cumsum()-T.pp
for e in T[(T.rd=='group stage')&T.competition_id.isin(['CL','EL'])&T.orden.isin([7,8])].itertuples():
    o={'pen':int(e.orden==7),'ult':int(e.orden==8),'dentro0':e.ptos>=11}
    for m in(70,80): p=e.ptos+pts(getattr(e,f'm{m}')); o[f'dentro{m}'],o[f'fuera{m}']=p>=11,(p<=6)
    res[e.game_id,e.club]=o
for e in T[(T.gru==1)&T.competition_id.isin(['FIWC','AFCN'])&T.orden.isin([2,3])].itertuples():
    o={'pen':int(e.orden==2),'ult':int(e.orden==3),'dentro0':0}
    for m in(70,80): p=e.ptos+pts(getattr(e,f'm{m}')); o[f'dentro{m}'],o[f'fuera{m}']=p>=6 if e.orden==2 else p>=4,p==0 and e.orden==3
    res[e.game_id,e.club]=o
R=pd.DataFrame([dict(game_id=i,club=c,**o) for (i,c),o in res.items()]); T=T.drop(columns=['dentro0','dentro70','dentro80','fuera70','fuera80','ult','pen']).merge(R,on=['game_id','club'],how='left')
for c in R.columns[2:]: T[c]=T[c].fillna(0).astype(int)
J=J.drop(columns='type').merge(T.drop(columns=['competition_type','round','pp','okg']),left_on=['game_id','club_id'],right_on=['game_id','club'])
J=J.sort_values(['player_id','date','game_id']); 
# amarillas que lleva en la competición (las dobles no cuentan); en CIT/FAC/CGB se borran al pasar a la fase final
J['fase']=np.where(J.competition_id.eq('CIT')&(J.qf|J.sf).astype(bool),1,0); y=pd.DataFrame([(a,b) for a,b in am if (a,b) not in doble],columns=['game_id','player_id']).merge(G[['game_id','competition_id','season','date','round']],on='game_id'); y['fase']=np.where(y.competition_id.eq('CIT')&y['round'].str.contains('Quarter|Semi|Final'),1,0)
Y=y.groupby(['player_id','competition_id','season','fase']).apply(lambda d:sorted(zip(d.date,d.game_id)),include_groups=False).to_dict(); J['lleva']=[sum(t<(d,i) for t in Y.get((p,c,s,f),())) for p,c,s,f,d,i in zip(J.player_id,J.competition_id,J.season,J.fase,J.date,J.game_id)]
n=ama.assign(n=ama.description.str.extract(r'^(\d+)\.')[0].astype(float))[['game_id','player_id','n']]; t=J.merge(n[n.n.notna()],on=['game_id','player_id']); t=t[t.fase==0]; print('la cuenta coincide con la web',round((t.n==t.lleva+1).mean(),4),t.groupby('competition_id').apply(lambda d:round((d.n==d.lleva+1).mean(),3),include_groups=False).to_dict())
J['pj']=J.groupby(['player_id','competition_id','season']).cumcount()
A=A.sort_values(['date','game_id']); c=A.groupby('player_id'); A['ya'],A['mi']=c.yellow_cards.cumsum(),c.minutes_played.cumsum(); m0=A.yellow_cards.sum()/A.minutes_played.sum(); A['date']=pd.to_datetime(A.date); J['date']=pd.to_datetime(J.date); J=pd.merge_asof(J.sort_values('date'),A[['player_id','date','ya','mi']].sort_values('date'),on='date',by='player_id',allow_exact_matches=False).fillna({'ya':0,'mi':0}); J['r90']=(J.ya+1200*m0)/(J.mi+1200)*90
W=pd.read_csv(P+'/player_valuations.csv.gz',usecols=['player_id','date','market_value_in_eur']); W['date']=pd.to_datetime(W.date); J=pd.merge_asof(J,W.dropna().sort_values('date'),on='date',by='player_id'); J['rv']=J.groupby(['game_id','club']).market_value_in_eur.rank(ascending=False)
pl=pd.read_csv(P+'/players.csv.gz',usecols=['player_id','position']).set_index('player_id').position; J['pos']=J.player_id.map(pl).fillna('Missing'); J['sucio']=J.game_id.isin(sucio)
J['peso']=J.rv<=5; J['top']=J.el>=J.groupby(['competition_id','season']).el.transform(lambda s:s.quantile(.8)); J['rep']=J.r90>=.25
c,l=J.competition_id,J.lleva; J['umb']=np.select([c.isin(PRI)&(l>=3),c.isin(PRI+PRE+['CDR'])],[4,2],1); fuera=(c.isin(PRI)&(J.sf==1)&(J.season>=2014))|(c.isin(['FAC','CGB'])&(J.sf==1)); J['ap']=(l==J.umb)&~fuera; J['libre']=~J.ap&~fuera
J['y']=(J.mam.notna()&~(J.mam>90)).astype(int)
for m in(70,80): J[f'en{m}']=(J.ini<m)&(J.fin>=m)&~(J.mam<m)&~J.sucio; J[f'y{m}']=((J.mam>=m)&(J.mam<=90)).astype(int)
J.drop(columns=['position','rd']).to_pickle(S); print(len(J),J.groupby('competition_id').ap.agg(['size','sum']).T.to_string()); print(J[J.tit].y.mean(),J[J.en70].y70.mean(),J[J.en80].y80.mean())
