import gzip,json,glob,re,numpy as np,pandas as pd
from datetime import timedelta
MALAS=re.compile('live|consensus|teamrankings|numberfire|accuscore|betradar',re.I)
def num(x):
    try:
        x=str(x).replace('+','');return 100. if x.upper()=='EVEN' else float(x)
    except: return np.nan
def dec(a):
    a=num(a);return np.nan if a!=a else 1+a/100 if a>=100 else 1-100/a if a<=-100 else a if 1<a<50 and False else np.nan
R=[]
def add(dep,i,t,c,h,a,to,qo,qu,sp,sh,sa,mh,ma):
    if MALAS.search(c or 'live'): return
    R.append((dep,str(i),t,c,h,a,num(to),dec(qo),dec(qu),num(sp),dec(sh),dec(sa),dec(mh),dec(ma)))
vis=set()
for f in sorted(glob.glob('/home/user/ag_datos/mapa/ligas/mapa__ligas_*.gz')):
    try:
        for l in gzip.open(f,'rt'):
            o=json.loads(l)
            if o['l'] not in('mlb','nhl') or o.get('tipo') not in(2,3) or 'FINAL' not in o['st']: continue
            if (o['l'],o['id']) in vis: continue
            vis.add((o['l'],o['id'])); h,a=num(o['eq']['home']['pts']),num(o['eq']['away']['pts'])
            for x in o['od']: add(o['l'],o['id'],o['t'],x['c'],h,a,x['to'],x['qo'],x['qu'],x['sp'],(x.get('h')or{}).get('so'),(x.get('a')or{}).get('so'),(x.get('h')or{}).get('ml'),(x.get('a')or{}).get('ml'))
    except EOFError: pass
raw=lambda dep,i,t,h,a,od:[add(dep,i,t,(x.get('provider')or{}).get('name'),h,a,x.get('overUnder'),x.get('overOdds'),x.get('underOdds'),x.get('spread'),(x.get('homeTeamOdds')or{}).get('spreadOdds'),(x.get('awayTeamOdds')or{}).get('spreadOdds'),(x.get('homeTeamOdds')or{}).get('moneyLine'),(x.get('awayTeamOdds')or{}).get('moneyLine')) for x in od]
n=0
for l in gzip.open('/home/user/datos/mlb/espn_odds.jsonl.gz','rt'):
    o=json.loads(l)
    if ('mlb',o['id']) in vis or o.get('gl') is None: continue
    md=o['fecha'][5:10]; raw('mlb' if '04-10'<=md<='11-10' else 'prim',o['id'],o['fecha'],o['gl'],o['gv'],o['odds'] or []); n+=1
g=pd.read_csv('/home/user/datos/nvp/games.csv',low_memory=False).set_index('game_id')
for l in gzip.open('/home/user/datos/nvp/espn_odds.jsonl.gz','rt'):
    o=json.loads(l)
    if o['game_id'] in g.index and g.home_score[o['game_id']]==g.home_score[o['game_id']]: q=g.loc[o['game_id']]; raw('nfl',o['game_id'],q.gameday+'T18:00Z',q.home_score,q.away_score,o['odds'] or [])
for f in sorted(glob.glob('/home/user/ag_datos/beis/beisuni__202[34].jsonl.gz')):
    for l in gzip.open(f,'rt'):
        o=json.loads(l); h,a=num(o['eq']['home']['pts']),num(o['eq']['away']['pts'])
        for x in o['od']: add('uni',o['id'],o['t'],x['c'],h,a,x.get('to'),x.get('qo'),x.get('qu'),x.get('sp'),None,None,x.get('mh'),x.get('ma'))
D=pd.DataFrame(R,columns='dep id t casa h a to qo qu sp sh sa mh ma'.split())
# NCAAF
c=pd.read_csv('/home/user/ag_datos/cfb/lin.csv.gz',usecols=['game_id','date_time','market_type','abbr','lines','odds','book','home_team_id','away_team_id','game_desc'],low_memory=False)
c=c[~c.book.fillna('live').str.contains(MALAS)]; c['id']=c.game_id.astype(str).str.split('.').str[0]
B=pd.read_pickle('/home/user/ag_datos/cfb/base.pkl'); B['id']=B.gid.astype(str); B=B.drop_duplicates('id').set_index('id')
c=c[c.id.isin(B.index)]; c['q']=c.odds.map(dec)
tt=c[c.market_type=='total'].copy(); tt['lado']=tt.abbr.str.lower().str[0]
T=tt.pivot_table(index=['id','book'],columns='lado',values=['lines','q'],aggfunc='first'); T.columns=[f'{x}_{y}' for x,y in T.columns]
T=T[(T.lines_o==T.lines_u)].rename(columns=dict(lines_o='to',q_o='qo',q_u='qu'))[['to','qo','qu']]
# lado local del hándicap y ganador: abbr frente a la línea del local de la base
s=c[c.market_type=='spread'].dropna(subset=['lines']).copy(); print(s.groupby(['id','book']).size().value_counts().head(3).to_dict())
desc=s.game_desc.str.split('@',n=1,expand=True); s['orden']=s.groupby(['id','book']).cumcount()
D.to_pickle('/home/user/ag_datos/ola5/mejorcuota/espn.pkl'); T.reset_index().to_pickle('/home/user/ag_datos/ola5/mejorcuota/cfbT.pkl')
print(D.groupby('dep').agg(f=('id','size'),p=('id','nunique'),t0=('t','min'),t1=('t','max')),n,len(T))
print(s[s.id==s.id.iloc[5000]][['game_desc','abbr','lines','odds','book','orden']].head(10)); print(B.loc[s.id.iloc[5000],['noml','nomv','hl','lc','ph','pa']].to_dict())
