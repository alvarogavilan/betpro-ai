import pandas as pd,numpy as np,gzip,json,re
from scipy.stats import norm
A='/home/user/ag_datos/ola5/mejorcuota/'
D=pd.read_pickle(A+'espn.pkl')
# Bet365 NFL (previa, hora propia)
g=pd.read_csv('/home/user/datos/nvp/games.csv',low_memory=False).drop_duplicates('game_id').set_index('game_id')
def fr(x):
    try: a,b=str(x).split('/'); return 1+float(a)/float(b)
    except: return np.nan
R=[]
for l in gzip.open('/home/user/datos/nvp/espn_odds.jsonl.gz','rt'):
    o=json.loads(l)
    for x in o['odds'] or []:
        if x['provider']['name']=='Bet 365' and o['game_id'] in g.index and g.home_score[o['game_id']]==g.home_score[o['game_id']]:
            t=x['bettingOdds']['teamOdds']; v=lambda k:t.get(k,{}).get('value'); q=g.loc[o['game_id']]; f=lambda k:float(v(k) or 'nan')
            R.append(('nfl',o['game_id'],q.gameday+'T18:00Z','Bet365 (otra hora)',q.home_score,q.away_score,f('preMatchTotalHandicap'),fr(v('preMatchTotalOver')),fr(v('preMatchTotalUnder')),f('preMatchSpreadHandicapHome'),fr(v('preMatchSpreadHome')),fr(v('preMatchSpreadAway')),fr(v('preMatchMoneyLineHome')),fr(v('preMatchMoneyLineAway'))))
D=pd.concat([D,pd.DataFrame(R,columns=D.columns)])
# NCAAF
B=pd.read_pickle('/home/user/ag_datos/cfb/base.pkl'); B['id']=B.gid.astype(str); B=B.drop_duplicates('id').set_index('id')
T=pd.read_pickle(A+'cfbT.pkl')
c=pd.read_csv('/home/user/ag_datos/cfb/lin.csv.gz',usecols=['game_id','market_type','abbr','lines','odds','book','home_team_id','away_team_id'],low_memory=False); c=c[c.market_type!='total'].dropna(subset=['abbr','game_id'])
c['id']=c.game_id.astype(str).str.split('.').str[0]; c=c[c.id.isin(B.index)&~c.book.fillna('live').str.contains('live|consensus|teamrankings|numberfire|accuscore',case=False)]
u=c.drop_duplicates(['id','abbr']); z=pd.concat([u[['abbr','home_team_id']].set_axis(['abbr','tm'],axis=1),u[['abbr','away_team_id']].set_axis(['abbr','tm'],axis=1)]); z=z.groupby(['abbr','tm']).size().reset_index(name='n').sort_values('n',ascending=False).drop_duplicates('abbr').set_index('abbr').tm
c['tm']=c.abbr.map(z); c['lado']=np.where(c.tm==c.home_team_id,'h',np.where(c.tm==c.away_team_id,'a',None)); c=c.dropna(subset=['lado'])
from base_dec import dec
c['q']=c.odds.map(dec); P=c.pivot_table(index=['id','book'],columns=['market_type','lado'],values=['lines','q'],aggfunc='first')
S=pd.DataFrame({'sp':P['lines','spread','h'],'spa':P['lines','spread','a'],'sh':P['q','spread','h'],'sa':P['q','spread','a'],'mh':P['q','money_line','h'],'ma':P['q','money_line','a']}); mal=(S.sp+S.spa).abs()>0.01; print('NCAAF hándicap incoherente',mal.mean().round(3)); S.loc[mal,['sp','sh','sa']]=np.nan
C=T.set_index(['id','book']).join(S.drop(columns='spa'),how='outer').reset_index().rename(columns={'book':'casa'}); C['dep']='ncaaf'; C['h']=C.id.map(B.ph); C['a']=C.id.map(B.pa); C['t']=C.id.map(B.t).dt.strftime('%Y-%m-%dT%H:%MZ'); hl=C.id.map(B.hl); k=C.sp.notna()&hl.notna(); print('signo hándicap igual que la base',(np.sign(C.sp[k])==np.sign(hl[k])).mean().round(3))
D=pd.concat([D,C[D.columns]],ignore_index=True)
def grupo(c):
    c=c.lower()
    for k,v in (('caesar','CZR'),('william hill','CZR'),('unibet','KAMBI'),('sugarhouse','KAMBI'),('draftkings','DK'),('bovada','BOV'),('bet365','B365'),('betfair','BF'),('westgate','WG'),('mgm','MGM'),('titan','TITAN')):
        if k in c: return v
    return c
D['g']=D.casa.map(grupo); D['y']=D.t.str[:4].astype(float); D=D.dropna(subset=['h','a','y'])
if 1: # béisbol universitario: lados de la cuota girados en ESPN (ya sabido)
    k=D.dep=='uni'; D.loc[k,['mh','ma']]=D.loc[k,['ma','mh']].values
SG=dict(mlb=4.45,nhl=2.35,nfl=13.3,ncaaf=16.5,uni=6.4,prim=4.9); SH=dict(nfl=13.2,ncaaf=16.)
RG=dict(mlb=(5,16),nhl=(4,9),nfl=(28,65),ncaaf=(28,95),uni=(6,25),prim=(5,18)); MX=dict(mlb=2.5,nhl=1.5,nfl=8,ncaaf=9,uni=4,prim=3)
m=1/D.qo+1/D.qu; ok=m.between(1,1.15)&D.to.between(D.dep.map(lambda d:RG[d][0]),D.dep.map(lambda d:RG[d][1]))&D.qo.between(1.4,2.9); D.loc[~ok,['to','qo','qu']]=np.nan
m=1/D.mh+1/D.ma; ok=m.between(1,1.15); D.loc[~ok,['mh','ma']]=np.nan
m=1/D.sh+1/D.sa; ok=m.between(1,1.15)&D.dep.isin(['nfl','ncaaf']); D.loc[~ok,['sp','sh','sa']]=np.nan
D['ph']=(1/D.mh)/(1/D.mh+1/D.ma); D['po']=(1/D.qo)/(1/D.qo+1/D.qu)
med=D.groupby(['dep','id']).ph.transform('median'); D['dm']=(D.ph-med).abs(); mt=D.groupby(['dep','id']).to.transform('median'); D['dt']=(D.to-mt).abs()/D.dep.map(MX)
q=D.groupby(['dep','casa','y']).agg(n=('dm','count'),cont=('dm',lambda x:(x>.15).mean()),nt=('dt','count'),ct=('dt',lambda x:(x>1).mean())); mala=q[((q.cont>.02)&(q.n>=30))|((q.ct>.02)&(q.nt>=30))]; print('casa-año fuera por directo:\n',mala.round(3).to_string())
D=D[~pd.MultiIndex.from_frame(D[['dep','casa','y']]).isin(mala.index)].copy()
D.loc[D.dm>.15,['mh','ma','ph']]=np.nan; D.loc[D.dt>1,['to','qo','qu','po']]=np.nan
D['mu']=D.to+D.dep.map(SG)*norm.ppf(D.po); D['psh']=(1/D.sh)/(1/D.sh+1/D.sa); D['mus']=-D.sp+D.dep.map(SH).astype(float)*norm.ppf(D.psh)   # margen local esperado
D=D.drop(columns=['dm','dt']); D['dia']=(pd.to_datetime(D.t,utc=True)-pd.Timedelta(hours=8)).dt.strftime('%Y-%m-%d'); D.drop_duplicates(['dep','id','casa']).to_pickle(A+'L.pkl'); print(D.groupby('dep')[['to','ph','sp']].count())
