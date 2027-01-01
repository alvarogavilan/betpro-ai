"""Kalshi TT Elite/Star: operaciones por partido como precio comprable de cada lado. Guarda lista de partidos."""
import gzip,json,collections,pickle,numpy as np
from datetime import datetime
ts=lambda s: datetime.fromisoformat(s.replace('Z','+00:00')).timestamp()
E=collections.defaultdict(list)
for s in ('KXTTELITEMATCH','KXTTSTARMATCH'):
    for l in gzip.open(f'/home/user/datos_mesa/act/kalshi_{s}.jsonl.gz','rt'): m=json.loads(l); E[(s,m['event_ticker'])].append(m)
R=[]
for (s,ev),M in E.items():
    if len(M)!=2: continue
    M.sort(key=lambda m:m['ticker']); y={('yes','no'):1,('no','yes'):0}.get((M[0]['result'],M[1]['result']))
    if y is None: continue
    o=[]
    for q,m in enumerate(M):
        for t,p,n,lado in m['tr']:
            p=float(p); k=q if lado=='yes' else 1-q; o.append((ts(t),k,p if lado=='yes' else 1-p,float(n)))
    o.sort(); R.append(dict(s=s,ev=ev,ini=ts(M[0]['occurrence_datetime'])-10800,fin=ts(M[0]['close_time']),a=M[0]['yes_sub_title'],b=M[1]['yes_sub_title'],y=y,t=np.array([x[0] for x in o]),k=np.array([x[1] for x in o],int),p=np.array([x[2] for x in o]),n=np.array([x[3] for x in o])))
R.sort(key=lambda r:(r['ini'],r['ev'])); pickle.dump(R,open('/home/user/ag_datos/ola5/mesa/kal.pkl','wb'))
print(len(R)); E=[r for r in R if r['s']=='KXTTELITEMATCH']
x=np.concatenate([(r['t']-r['ini'])/60 for r in E]); print('ops por min desde inicio',np.histogram(x,[-1e9,-60,-30,-10,0,2,5,10,15,20,30,1e9])[0])
d=np.array([(r['fin']-r['ini'])/60 for r in E]); print('dur',np.percentile(d,[5,25,50,75,95]))
v=[((r['t']>r['ini']+120)&(r['t']<r['fin'])).sum() for r in E]; print('partidos con >=10 ops en juego',np.sum(np.array(v)>=10),'mediana',np.median(v)); import time
print(time.strftime('%F',time.gmtime(E[0]['ini'])),time.strftime('%F',time.gmtime(E[-1]['ini'])))
