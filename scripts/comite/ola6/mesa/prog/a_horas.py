# recupera la hora (cubo de 30 min) de cada evento por fuerza bruta del identificador
import sqlite3,sys,pandas as pd,json
from hashlib import sha256
from datetime import datetime,timedelta,timezone
c=sqlite3.connect('file:%s?mode=ro'%sys.argv[1],uri=True)
d=pd.read_sql('select * from odds_snapshots',c)
N=lambda s:' '.join(str(s).casefold().split())
ev={}
for k,g in d[d.market.isin(['ML','Spread'])].groupby('event_key'):
    s=list(dict.fromkeys(g.selection)); ev[k]=(s,sorted(g.observed_at.unique()))
out=[];mal=0
for k,(s,obs) in ev.items():
    if len(s)!=2: mal+=1; continue
    a=sorted(map(N,s)); t0=datetime.fromisoformat(obs[0]).replace(second=0,microsecond=0); t0=t0.replace(minute=t0.minute//30*30)-timedelta(hours=24)
    hit=None
    for i in range(0,48*40):
        t=t0+timedelta(minutes=30*i)
        if 'evt_'+sha256(f"{t.isoformat()}|{a[0]}|{a[1]}".encode()).hexdigest()[:24]==k: hit=t;break
    out.append((k,s[0],s[1],hit,obs[0],obs[-1],len(obs)))
e=pd.DataFrame(out,columns=['k','s0','s1','cubo','obs0','obs1','nobs'])
e['cubo']=pd.to_datetime(e.cubo,utc=True); e['o0']=pd.to_datetime(e.obs0,utc=True); e['o1']=pd.to_datetime(e.obs1,utc=True)
print('eventos',len(ev),'sin dos nombres',mal,'con hora',e.cubo.notna().sum(),'sin hora',e.cubo.isna().sum())
h=(e.cubo-e.o0).dt.total_seconds()/3600; print('horas hasta el cubo desde la primera foto');print(h.describe(percentiles=[.01,.05,.25,.5,.75,.95,.99]))
h=(e.cubo-e.o1).dt.total_seconds()/3600; print(h.describe(percentiles=[.01,.05,.25,.5,.75,.95,.99])); print('última foto posterior al final del cubo',(h<-.5).sum(),'dentro del cubo',((h>=-.5)&(h<0)).sum())
d.to_pickle(sys.argv[2]+'/cuotas.pkl'); e.to_pickle(sys.argv[2]+'/eventos.pkl')
print(e.sample(12,random_state=1)[['s0','s1','cubo','obs0','nobs']].to_string())
