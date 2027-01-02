import pandas as pd,json,glob,re,unicodedata,collections as C,sys,numpy as np
B='/home/user/ag_datos/ola6/mesa/'
def lim(s):
    s=unicodedata.normalize('NFKD',str(s)).encode('ascii','ignore').decode().lower()
    s=re.sub(r'\(.*?\)','',s); s=re.sub(r'\b(sr|jr|ml|st)\b\.?','',s)
    return re.sub(r"[^a-z/ ]",' ',s.replace("'",'')).split()
L={'y':'i','w':'v'}
def tok(s):
    t=lim(s); largos=[x for x in t if len(x)>1]; ini=[x for x in t if len(x)==1]
    return frozenset(largos),frozenset(ini)
def igual(p,q):   # p Bet365, q fuente
    (A,a),(B_,b)=p,q
    if not A or not B_: return False
    c=A&B_
    if not c: return False
    ra,rb=A-c,B_-c
    if not ra and not rb and (not a or not b or a&b): return True
    i=a|{x[0] for x in ra}; j=b|{x[0] for x in rb}
    if not i or not j: return len(A)>=2 and len(c)>=2
    return bool(i&j)
R=[]
s=pd.read_pickle('/home/user/datos_mesa/setka.pkl')
for r in s.itertuples():
    if 1790553600<=r.ini<1793232000: R.append(('setka',r.lig,r.ini,r.a,r.b,r.y,None,r.ev))
for k in pd.read_pickle('/home/user/ag_datos/ola5/mesa/kal.pkl'):
    if k['ini']>=1790553600: R.append(('kalshi',k['s'],k['ini'],k['a'],k['b'],k['y'],None,k['ev']))
vis=set()
for f in sorted(glob.glob(B+'x/tt/gmalbert_table-tennis/data/flashscore/*/matches.json')):
    for m in json.load(open(f))['matches']:
        if not('2026-09-28'<=m['time'][:10]<='2026-10-29') or m['match_id'] in vis: continue
        try: h,a=int(m['score_home']),int(m['score_away'])
        except: continue
        if h==a: continue
        vis.add(m['match_id']); R.append(('flash',m['tournament'],pd.Timestamp(m['time'],tz='UTC').timestamp(),m['home_player'],m['away_player'],float(h>a),(h,a),m['match_id']))
R=pd.DataFrame(R,columns=['f','lig','ini','a','b','y','sets','id']); print(R.groupby('f').ini.agg(['count','min','max']))
R['ta']=R.a.map(tok);R['tb']=R.b.map(tok); R=R.sort_values('ini').reset_index(drop=True); ini=R.ini.values
e=pd.read_pickle(B+'eventos.pkl'); out=[]
for r in e.itertuples():
    t=r.cubo.timestamp(); p,q=tok(r.s0),tok(r.s1)
    i0,i1=np.searchsorted(ini,[t-3*3600,t+4*3600]); c=[]
    for i in range(i0,i1):
        x=R.iloc[i] if False else None
        ta,tb=R.at[i,'ta'],R.at[i,'tb']
        if igual(p,ta) and igual(q,tb): c.append((abs(ini[i]-t-900),i,1))
        elif igual(p,tb) and igual(q,ta): c.append((abs(ini[i]-t-900),i,0))
    c.sort(); out.append((c[0][1],c[0][2],len(c)) if c else (-1,-1,0))
e[['i','dir','nc']]=out
e=e.merge(R[['f','lig','ini','y','sets','id']],left_on='i',right_index=True,how='left')
e['dt']=(e.ini-e.cubo.map(lambda x:x.timestamp()))/60
e.to_pickle(B+'enlace.pkl'); R.drop(columns=['ta','tb']).to_pickle(B+'result.pkl')
print('enlazados',(e.nc>0).sum(),'ambiguos',(e.nc>1).sum()); print(e[e.nc>0].groupby(['f','lig']).dt.describe().to_string())
print('con dt en [0,30):',e.dt.between(0,29.99).sum())
n=e[e.nc==0]; print(n.sample(25,random_state=3)[['s0','s1','cubo']].to_string())
e['dia']=e.cubo.dt.date; print(e.assign(en=e.nc>0).groupby('dia').en.agg(['count','sum']).T.to_string())
