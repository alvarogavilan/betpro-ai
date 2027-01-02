# motor (afinada.py) repasado dia a dia 2012-2026: estado completo vs estado sin los partidos que cruzan medianoche NY
import glob,gzip,json,sys,copy,collections as c,pandas as pd,numpy as np
from datetime import datetime
from zoneinfo import ZoneInfo
sys.path.insert(0,'/home/user/betpro-ai/scripts/comite/ncaab_arbitros'); import afinada as AF
ET=ZoneInfo('America/New_York')
def par(s):
    try: return float(str(s).split('-')[1])
    except Exception: return None
def num(x):
    try: return float(x)
    except Exception: return None
D=pd.read_pickle('/home/user/ag_datos/ncaab_lineas.pkl'); D['id']=D.id.astype(str); D=D.drop_duplicates('id').set_index('id'); print([x for x in D.columns])
L=D[['to','qu','ph','pa']+(['sp'] if 'sp' in D else ['h'] )].to_dict('index')
P=c.defaultdict(list); vis=set()
for f in sorted(glob.glob('dl/ncaab/*.gz')):
    for l in gzip.open(f,'rt'):
        r=json.loads(l)
        if not r.get('fecha') or str(r['id']) in vis: continue
        vis.add(str(r['id'])); b=r.get('box') or {}; h,a=b.get('home') or {},b.get('away') or {}; e=r.get('eq') or {}
        t=datetime.fromisoformat(r['fecha'].replace('Z','+00:00')).astimezone(ET)
        x,y=par(h.get('freeThrowsMade-freeThrowsAttempted')),par(a.get('freeThrowsMade-freeThrowsAttempted')); u,v=num(h.get('fouls')),num(a.get('fouls'))
        P[t.date()].append(dict(id=str(r['id']),hh=t.hour+t.minute/60,eq=[str((e.get(k)or{}).get('id')) for k in('home','away')],refs=[o['n'] for o in r.get('ofic') or [] if o.get('n')],fta=x+y if None not in(x,y) else None,fou=u+v if None not in(u,v) else None))
A=AF.nuevo();B=None;R=[]
for d in sorted(P):
    tm=d.year if d.month>=8 else d.year-1
    if tm>=2021 and B is None: B=copy.deepcopy(A)
    if d.year>=2018:
      for p in P[d]:
        l=L.get(p['id']); 
        if not l or not p['refs'] or not(90<=l['to']<=220): continue
        s=l.get('sp',l.get('h'))
        if s is None or s!=s: continue
        pa=AF.prediccion(A,p['refs'],p['eq'],l['to'],s,tm); pb=AF.prediccion(B,p['refs'],p['eq'],l['to'],s,tm) if B else None
        R.append((str(d),p['id'],p['hh'],pa,pb,l['to'],l['qu'],l['ph']+l['pa'],tm))
    AF.dia(A,P[d],tm,d)
    if B: AF.dia(B,[p for p in P[d] if p['hh']<21.9],tm,d)
R=pd.DataFrame(R,columns='d id hh pa pb to qu pts tm'.split()); R.to_pickle('sal/noct.pkl')
