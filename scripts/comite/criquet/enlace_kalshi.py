import gzip,json,collections,glob,re,unicodedata,pandas as pd,numpy as np
from datetime import datetime,timezone
S='/tmp/claude-0/s/121186258727/scratchpad/'
ts=lambda s:datetime.fromisoformat(s.replace('Z','+00:00')).timestamp()
FEM=re.compile(r"women|\(w\)|\bw\b|womens",re.I)
def n(s):
    s=unicodedata.normalize('NFKD',s or '').encode('ascii','ignore').decode().lower(); s=FEM.sub(' ',s); s=re.sub(r"\bunder[- ]?19s?\b|\bu19\b",' u19 ',s); s=re.sub(r'[^a-z0-9 ]',' ',s)
    return frozenset(x for x in s.split() if x not in('cricket','club','team','the','s','xi','cc','men','mens'))
def sim(a,b): return len(a&b)/max(1,min(len(a),len(b))) if a and b else 0
M=[json.loads(l) for l in gzip.open(S+'criq/criquet__kalshi_mercados.jsonl.gz','rt')]
V={}
for l in gzip.open(S+'criq/criquet__kalshi_velas.jsonl.gz','rt'):
    t,a,c=json.loads(l); V[t]=(a,c)
SER={'KXT20MATCH':0,'KXWT20MATCH':1,'KXWHUNDREDMATCH':1,'KXWPLGAME':1}
ev=collections.defaultdict(list)
for m in M:
    if m['serie'] in SER and m['ticker'] in V: ev[m['event_ticker']].append(m)
P={}
for f in glob.glob(S+'criq/criquet__espn_partidos_*'):
    for l in gzip.open(f,'rt'):
        r=json.loads(l)
        if len(r['eq'])==2: P[r['id']]=r
B={}
for f in glob.glob(S+'criq/criquet__espn_bolas_*'):
    for l in gzip.open(f,'rt'):
        i,b=json.loads(l); 
        if b: B[i]=b
por=collections.defaultdict(list)
for i,r in P.items(): por[int(ts(r['fecha'])//86400)].append(i)
R=[];sin=0
for e,ms in ev.items():
    ms=[m for m in ms if m['result'] in('yes','no')]
    if len(ms)!=2 or sum(m['result']=='yes' for m in ms)!=1: continue
    c=ts(ms[0]['close_time']); fem=SER[ms[0]['serie']]; k=[n(m.get('yes_sub_title')) for m in ms]; best=None
    for d in (int(c//86400)-1,int(c//86400)):
        for i in por.get(d,[]):
            r=P[i]; t0=ts(r['fecha'])
            if not 0<c-t0<8*3600: continue
            txt=(r['liga']or'')+' '.join(q['n']for q in r['eq'])
            q=[n(x['n']) for x in r['eq']]
            for o in((0,1),(1,0)):
                s=min(sim(k[0],q[o[0]]),sim(k[1],q[o[1]]))
                if s>=.6 and(best is None or(s,-abs(c-t0-3.4*3600))>best[0]): best=((s,-abs(c-t0-3.4*3600)),i,o,bool(FEM.search(txt)))
    if not best: sin+=1; continue
    R.append(dict(ev=e,serie=ms[0]['serie'],id=best[1],s=best[0][0],fem=fem,femE=best[3],t=[ms[0]['ticker'],ms[1]['ticker']],o=best[2],res=[m['result']=='yes' for m in ms],close=c))
R=pd.DataFrame(R); print('enlazados',len(R),'sin pareja',sin,'repetidos',R.id.duplicated().sum()); print(R.s.describe())
R['bolas']=[len(B.get(i,[]))for i in R.id]; R['horas']=[np.mean([bool(x[2])for x in B[i]])if i in B else 0 for i in R.id]
A=pd.read_pickle(S+'crq/t20.pkl').set_index('id'); R['cs']=R.id.isin(A.index)
# ganador según ESPN
R['okg']=[ (lambda w:None if len(w)!=1 else P[i]['eq'][o[0 if r[0] else 1]]['w'] in('true',True))([q for q in P[i]['eq'] if q['w'] in('true',True)]) for i,o,r in zip(R.id,R.o,R.res)]
print(R.okg.value_counts(dropna=False)); print('con bolas',(R.bolas>100).sum(),'con hora',(R.horas>.8).sum(),'con hora y cricsheet',((R.horas>.8)&R.cs).sum(), 'cricsheet',R.cs.sum())
R['liga']=[P[i]['liga']for i in R.id]; print(R[R.horas>.8].groupby(['liga']).size().sort_values(ascending=False).head(25))
x=R[R.okg==False].head(5); print(x[['ev','liga']]) 
R.to_pickle(S+'crq/enlace.pkl'); pd.to_pickle((V,{i:B[i] for i in R.id if i in B},{i:P[i] for i in R.id}),S+'crq/enlace_datos.pkl')
i=R[R.horas>.8].id.iloc[0]; print([ (b[0],b[4],b[2])for b in B[i]][:8]); print(P[i]['fecha'])
