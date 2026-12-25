"""Árbitro, estadio y público de cada partido en la API pública de ESPN. Uso: python3 espn_arbitros.py <liga> <año inicial> <salida.jsonl.gz>
Sondea antes 6 partidos por año: si ninguno trae árbitro, ese año se salta. Si ESPN responde 403/429, para."""
import sys,json,gzip,time,urllib.request,urllib.error,datetime as dt
from concurrent.futures import ThreadPoolExecutor
L,A0,S=sys.argv[1],int(sys.argv[2]),sys.argv[3]; B=f'https://site.api.espn.com/apis/site/v2/sports/soccer/{L}/'; PARA=[]
def j(u):
    for i in range(3):
        if PARA: return {}
        try:
            with urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'research-script/1.0'}),timeout=30) as r: return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code in(403,429): PARA.append(e.code); print('ESPN dice',e.code,'→ se para'); return {}
            if e.code in(400,404): return {}
            time.sleep(2*(i+1))
        except Exception: time.sleep(2*(i+1))
    return {}
def lista(y):  # la API de fútbol no admite rangos (400): día a día
    o={}; ds=[dt.date(y,1,1)+dt.timedelta(days=i) for i in range(366)]; ds=[d for d in ds if d.year==y and d<dt.date.today()]
    for r in EX.map(lambda d:j(f'{B}scoreboard?dates={d:%Y%m%d}&limit=300').get('events',[]),ds):
        for e in r:
            c=e['competitions'][0]
            if not e.get('status',{}).get('type',{}).get('completed'): continue
            t={x['homeAway']:x for x in c['competitors']}
            if len(t)==2: o[e['id']]=dict(id=e['id'],liga=L,fecha=e['date'],local=t['home']['team'].get('displayName'),visitante=t['away']['team'].get('displayName'),gl=t['home'].get('score'),gv=t['away'].get('score'),neutral=c.get('neutralSite'),fase=(e.get('season') or {}).get('slug'))
    return list(o.values())
def det(p):
    g=j(f'{B}summary?event={p["id"]}').get('gameInfo') or {}; v=g.get('venue') or {}
    return {**p,'arb':[[o.get('displayName') or o.get('fullName'),(o.get('position') or {}).get('name')] for o in g.get('officials') or []],'estadio':v.get('fullName'),'eid':v.get('id'),'ciudad':(v.get('address') or {}).get('city'),'cesped':v.get('grass'),'publico':g.get('attendance')}
n=c=0; ex=EX=ThreadPoolExecutor(6)
with gzip.open(S,'wt') as f:
    for y in range(A0,2027):
        if PARA: break
        q=lista(y); m=q[::max(1,len(q)//6)][:6]; s=sum(bool(d['arb']) for d in ex.map(det,m))
        if not s: print(L,y,'partidos',len(q),'sin árbitro en la muestra'); [f.write(json.dumps({**p,'arb':[]},ensure_ascii=False)+'\n') for p in q]; continue
        k=0
        for d in ex.map(det,q): k+=bool(d['arb']); f.write(json.dumps(d,ensure_ascii=False)+'\n')
        print(L,y,'partidos',len(q),'con árbitro',k,flush=True); n+=len(q); c+=k
print('TOTAL',L,n,c)
