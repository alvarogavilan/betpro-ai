"""Paso 1 de las ideas de jugador (J01-J07, E01-E03) con Transfermarkt 2012-26. Uso: python3 -I jugadores.py <dir trabajo> <dir tm>"""
import sys,numpy as np,pandas as pd
from collections import defaultdict,Counter
W,TM=sys.argv[1:3]
g=pd.read_pickle(W+'/games.pkl'); O=pd.read_pickle(W+'/onces.pkl'); E=pd.read_pickle(W+'/ev.pkl'); M=pd.read_pickle(W+'/M.pkl'); G=pd.read_pickle(W+'/B2.pkl')[['gid','div','fecha','mH','mA','gh','ga','temp']]
a=pd.read_csv(TM+'/appearances.csv.gz',usecols=['game_id','player_id','player_club_id','date','competition_id','goals','yellow_cards','minutes_played'],low_memory=False,parse_dates=['date'])
P=pd.read_csv(TM+'/players.csv.gz',usecols=['player_id','sub_position','date_of_birth'],parse_dates=['date_of_birth']).set_index('player_id')
a=a.merge(O[O.tit][['game_id','player_id']].assign(tit=1),on=['game_id','player_id'],how='left'); a['tit']=a.tit.fillna(0); a=a.sort_values(['date','game_id']).reset_index(drop=True)
gm=g.set_index('game_id'); a['casa']=(a.player_club_id==a.game_id.map(gm.home_club_id)).astype(int); a['riv']=np.where(a.casa==1,a.game_id.map(gm.away_club_id),a.game_id.map(gm.home_club_id)); a['s']=a.game_id.map(gm.season)
# tasas anteriores
a['m0']=a.groupby('player_id').minutes_played.cumsum()-a.minutes_played; a['g0']=a.groupby('player_id').goals.cumsum()-a.goals
k=a.groupby(['player_id']); r=a.goals.groupby(a.player_id).transform(lambda x:x.shift().ewm(halflife=25).mean()); mm=a.minutes_played.groupby(a.player_id).transform(lambda x:x.shift().ewm(halflife=25).mean()); a['rt']=(r.fillna(0)/mm.clip(lower=20).fillna(60)*90)
lig=G.dropna(subset=['gid']).set_index('gid'); a=a[a.game_id.isin(lig.index)&(a.tit==1)].copy(); pos=a.player_id.map(P.sub_position).fillna('x'); a['pos']=pos; a=a[pos!='Goalkeeper']
a['fz']=np.where(a.casa==1,a.game_id.map(lig.mH),a.game_id.map(lig.mA)); a['yg']=(a.goals>0).astype(int)
from sklearn.linear_model import LogisticRegression
pm=a.groupby('pos').yg.mean(); w=a.m0/(a.m0+900); a['ra']=w*a.rt.clip(0,1.3)+(1-w)*a.pos.map(pm)
X=np.c_[np.log(a.ra+.02),a.ra,np.log(a.fz.clip(.3,4)),np.log(a.pos.map(pm)+.01),a.m0.clip(0,2000)/2000]; a['e']=LogisticRegression(max_iter=300).fit(X,a.yg).predict_proba(X)[:,1]
print('titulares',len(a),'marca',a.yg.mean().round(4)); Q=pd.qcut(a.e,10,duplicates='drop'); print(a.groupby(Q,observed=True)[['e','yg']].mean().round(3).T.to_string())
def f(n,m,col='yg',ex='e'):
    x=a[m]; r,e=x[col].sum(),x[ex].sum(); z=(r-e)/np.sqrt((x[ex]*(1-x[ex])).sum()) if len(x) else 0
    ep=' '.join(f'{(y[col].sum()/max(y[ex].sum(),.01)):.2f}' for y in (x[x.date<'2018-07-01'],x[(x.date>='2018-07-01')&(x.date<'2022-07-01')],x[x.date>='2022-07-01'])); print(f'{n:58} n {len(x):6} real {x[col].mean():.3f} esperado {x[ex].mean():.3f} cociente {r/max(e,.01):.2f} z {z:+.2f} | épocas {ep}'); return x
# J01 ex club: último partido con el club rival hace ≤ 3 años, ≥ 15 partidos con él
al=pd.read_csv(TM+'/appearances.csv.gz',usecols=['player_id','player_club_id','date'],parse_dates=['date']); u=al.groupby(['player_id','player_club_id']).date.apply(lambda s:np.sort(s.values)).to_dict()
def exc(p,c,d):
    v=u.get((p,c)); 
    if v is None: return 0
    n=np.searchsorted(v,np.datetime64(d)); return int(n>=15 and (np.datetime64(d)-v[n-1])/np.timedelta64(1,'D')<=1100)
a['ex']=[exc(p,c,d) for p,c,d in zip(a.player_id,a.riv,a.date)]
f('J01 contra su ex club',a.ex==1); f('J01 … solo delanteros y extremos',(a.ex==1)&a.pos.isin(['Centre-Forward','Second Striker','Left Winger','Right Winger','Attacking Midfield']))
# tarjeta contra el ex: tasa propia sencilla
yr=a.yellow_cards.clip(0,1); a['yc']=yr; py=a.groupby('pos').yc.mean(); c0=a.groupby('player_id').yc.cumsum()-a.yc; n0=a.groupby('player_id').cumcount(); a['ey']=(c0+15*a.pos.map(py))/(n0+15); a['ey']*=a.yc.sum()/a.ey.sum(); f('idea 30: tarjeta contra su ex club',a.ex==1,'yc','ey')
# J02 máximo goleador en las dos últimas jornadas
n=a.groupby(['competition_id','s','player_id']).goals; allg=pd.read_csv(TM+'/appearances.csv.gz',usecols=['game_id','player_id','competition_id','goals','date','player_club_id'],parse_dates=['date']); allg=allg[allg.game_id.isin(lig.index)]; allg['s']=allg.game_id.map(gm.season); allg['j']=pd.to_numeric(allg.game_id.map(gm['round']).astype(str).str.extract(r'^(\d+)\. Match')[0].values)
J=[];K=[]
for (c,s),x in allg.groupby(['competition_id','s']):
    mx=x.j.max()
    if not mx>=20 or (c=='DK1') : continue
    for jj in range(int(mx),int(mx)-10,-1):
        t=x[x.j<jj].groupby('player_id').goals.sum().sort_values(ascending=False)
        if len(t): (J if jj>=mx-1 else K).extend([(int(gid),p) for gid,p in x[x.j==jj][['game_id','player_id']].itertuples(index=False) if t.get(p,0)>=t.iloc[0]-1 and t.get(p,0)>=10])
sj=set(J); a['pic']=[(int(i),p) in sj for i,p in zip(a.game_id,a.player_id)]; f('J02 a tiro del máximo goleador, 2 últimas jornadas',a.pic); ck=set(K); f('   control: lo mismo de la 3.ª a la 10.ª por el final',pd.Series([(int(i),p) in ck for i,p in zip(a.game_id,a.player_id)],a.index))
# J03 cifra redonda
lt=allg.sort_values('date'); lt['gt']=lt.groupby(['competition_id','s','player_id']).goals.cumsum()-lt.goals; gt=lt.set_index(['game_id','player_id'])['gt']; a['gt']=gt.reindex(pd.MultiIndex.from_frame(a[['game_id','player_id']])).values
tc=pd.read_csv(TM+'/appearances.csv.gz',usecols=['game_id','player_id','player_club_id','goals','date'],parse_dates=['date']).sort_values('date'); tc['gc']=tc.groupby(['player_id','player_club_id']).goals.cumsum()-tc.goals; a['gc']=tc.set_index(['game_id','player_id'])['gc'].reindex(pd.MultiIndex.from_frame(a[['game_id','player_id']])).values
f('J03 a un gol de 10, 15, 20, 25, 30 en liga',a['gt'].isin([9,14,19,24,29])); f('J03 a un gol de 50 o 100 con el club',a.gc.isin([49,99])); f('   control: 8, 13, 18, 23 y 11, 16, 21',a['gt'].isin([8,13,18,23,11,16,21]))
# J04 cumpleaños
b=a.player_id.map(P.date_of_birth); f('J04 el día de su cumpleaños',(b.dt.month==a.date.dt.month)&(b.dt.day==a.date.dt.day)); dd=(a.date-pd.to_datetime(dict(year=a.date.dt.year,month=b.dt.month.fillna(1),day=b.dt.day.fillna(1).clip(upper=28)))).dt.days; f('J04 de 1 a 3 días después',dd.between(1,3))
# J05 lanzador de penaltis ausente
pe=E[(E.type=='Goals')&E.description.astype(str).str.contains('Penalty')&~E.description.astype(str).str.contains('ebound')].sort_values('date'); pc=defaultdict(list); pp=defaultdict(list)
for d,c,p in zip(pe.date,pe.club_id,pe.player_id): pc[c].append((d,p)); pp[p].append(d)
tt=O[O.tit&O.game_id.isin(lig.index)].groupby(['game_id','club_id']).player_id.agg(list); sus=set(); titl=set(); D=pd.Timedelta
for (gi,c),L in tt.items():
    d=gm.at[gi,'date']; v=[p for x,p in pc.get(c,[]) if x<d and (d-x).days<=400][-5:]
    if len(v)<2: continue
    q,n=Counter(v).most_common(1)[0]
    if n<2: continue
    if q in L: titl.add((gi,q)); continue
    z=[(sum(x<d and (d-x).days<=1100 for x in pp.get(p,[])),p) for p in L]; z=max(z)
    if z[0]>=1: sus.add((gi,z[1]))
ky=list(zip(a.game_id,a.player_id)); a['sus']=[x in sus for x in ky]; f('J05 lanzador suplente con el titular fuera',a.sus); f('   referencia: lanzador titular en el once',pd.Series([x in titl for x in ky],a.index))
pg=set(zip(pe.game_id,pe.player_id)); x=a[a.sus]; print('   marca de penalti: sustituto %.3f, resto de su perfil'%np.mean([(i,p) in pg for i,p in zip(x.game_id,x.player_id)]))
# J06 primer once con club nuevo
fc=tc.merge(O[O.tit][['game_id','player_id']],on=['game_id','player_id']).drop_duplicates(['player_id','player_club_id']); pri=set(zip(fc.game_id,fc.player_id)); a['pri']=[x in pri for x in ky]; f('J06 primer once con el club nuevo (≥ 2.000 min de historia)',a.pri&(a.m0>=2000)); f('   delanteros',a.pri&(a.m0>=2000)&a.pos.isin(['Centre-Forward','Left Winger','Right Winger','Second Striker']))
# J07 delantero contra portero suplente
m=M[M.k=='P03']; m=m.assign(gid=G.gid.reindex(m.i).values); ps=set(zip(m.gid,m.l)); a['ps']=[(i,-1 if c else 1) in ps for i,c in zip(a.game_id,a.casa)]; f('J07 contra portero suplente',a.ps); m=M[M.k=='P04']; m=m.assign(gid=G.gid.reindex(m.i).values); ps4=set(zip(m.gid,m.l)); f('J07 contra tercer portero o debutante',pd.Series([(i,-1 if c else 1) in ps4 for i,c in zip(a.game_id,a.casa)],a.index))
# E03 último partido en casa del veterano (≥ 200 partidos en el club; no vuelve a jugar con él)
nc=tc.groupby(['player_id','player_club_id']).cumcount(); tc['nc']=nc; fi=tc.groupby(['player_id','player_club_id']).date.max(); a['nc']=tc.set_index(['game_id','player_id'])['nc'].reindex(pd.MultiIndex.from_frame(a[['game_id','player_id']])).values; uf=fi.reindex(pd.MultiIndex.from_arrays([a.player_id,a.player_club_id])).values; me=a.date.dt.month
f('E03 despedida: últimos 8 días en el club, ≥ 200 partidos, mayo',(a.nc>=200)&((pd.Series(uf,a.index)-a.date).dt.days<=8)&me.isin([5,6]))
a[['game_id','player_id','date','e','yg','ex','sus','pri','ps','gt']].to_pickle(W+'/J.pkl')
# E01 / E02 directo
gl=E[(E.type=='Goals')&E.game_id.isin(lig.index)&(E.minute>0)]; gg=defaultdict(list)
own=gl.description.astype(str).str.contains('wn-goal')
for i,m_,c in zip(gl.game_id,gl.minute,gl.club_id): gg[i].append((m_,c))
su=E[(E.type=='Substitutions')&E.game_id.isin(lig.index)&E.description.astype(str).str.contains('Injury')&E.minute.between(1,25)]
def tras(L,nom):
    f1=[];c1=[];ef=[];ec=[]
    for gi,t,c in L:
        if gi not in gm.index: continue
        h=gm.at[gi,'home_club_id']==c; mf,mc=(lig.at[gi,'mH'],lig.at[gi,'mA']) if h else (lig.at[gi,'mA'],lig.at[gi,'mH']); T=(94-t)/94*1.06
        f1.append(sum(m_>t and k==c for m_,k in gg[gi])); c1.append(sum(m_>t and k!=c for m_,k in gg[gi])); ef.append(mf*T); ec.append(mc*T)
    f1,c1,ef,ec=map(np.array,(f1,c1,ef,ec)); s=lambda x:x.mean()/x.std()*len(x)**.5; print(f'{nom}: n {len(f1)} | marca {f1.mean():.2f} (esp. {ef.mean():.2f}, z {s(f1-ef):+.2f}) | encaja {c1.mean():.2f} (esp. {ec.mean():.2f}, z {s(c1-ec):+.2f}) | goles {(f1+c1).mean():.2f} (esp. {(ef+ec).mean():.2f}, z {s(f1+c1-ef-ec):+.2f})')
one=su.sort_values('minute').drop_duplicates('game_id'); tras(list(zip(one.game_id,one.minute,one.club_id)),'E01 lesión y cambio antes del 25')
ran=[(gi,12,gm.at[gi,'home_club_id' if i%2 else 'away_club_id']) for i,gi in enumerate(lig.index[::9])]; tras(ran,'   control: partidos cualesquiera desde el min 12')
C=E[(E.type=='Cards')&E.game_id.isin(lig.index)&E.description.astype(str).str.contains('ed card|econd yellow')&(E.minute.between(1,80))]; gkp=set(P.index[P.sub_position=='Goalkeeper']); r=C.sort_values('minute').drop_duplicates('game_id')
tras([(i,m_,c) for i,m_,c,p in zip(r.game_id,r.minute,r.club_id,r.player_id) if p in gkp],'E02 expulsan al portero'); tras([(i,m_,c) for i,m_,c,p in zip(r.game_id,r.minute,r.club_id,r.player_id) if p not in gkp],'   expulsan a un jugador de campo')
