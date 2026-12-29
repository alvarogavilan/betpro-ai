"""¿Qué da ESPN en béisbol y sófbol universitario? (total, hándicap con cuota, árbitros, lanzadores, notas de torneo). Corre en Actions."""
import json,os,urllib.request,datetime as dt
from concurrent.futures import ThreadPoolExecutor
UA={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) research-script'}
def get(u):
    for _ in range(3):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=25).read())
        except Exception as e: err=str(e)
    return {'error':err}
S='https://site.api.espn.com/apis/site/v2/sports/baseball/'; C='https://sports.core.api.espn.com/v2/sports/baseball/leagues/'; O={}
for lg in('college-baseball',):   # sófbol: 36 días mirados el 29/12/2026, 0 partidos con línea
    for y in range(2023,2027):
        for m,d in((2,17),(3,10),(4,14),(5,12),(5,18),(6,1)):
            D=dt.date(y,m,d); ev=get(f'{S}{lg}/scoreboard?dates={D:%Y%m%d}&limit=400').get('events') or []; ev=[e for e in ev if e.get('id')]
            def o(e): return e,get(f'{C}{lg}/events/{e["id"]}/competitions/{e["id"]}/odds')
            with ThreadPoolExecutor(8) as ex: R=list(ex.map(o,ev[:80]))
            con=[(e,q) for e,q in R if any(x.get('overUnder') for x in q.get('items') or [])]; al=sum(1 for e,q in R if q.get('items'))
            print(lg,D,'partidos',len(ev),'con algo',al,'con total',len(con),{(x.get('provider') or {}).get('name') for e,q in con for x in q['items']},flush=True)
            if con and m in(4,5) and lg+str(y) not in O:
                e,q=con[0]; i=e['id']; O[lg+str(y)]=dict(ev=e,odds=q,comp=get(f'{C}{lg}/events/{i}/competitions/{i}'),off=get(f'{C}{lg}/events/{i}/competitions/{i}/officials'),pro=get(f'{C}{lg}/events/{i}/competitions/{i}/probables'),sum=get(f'{S}{lg}/summary?event={i}'))
os.makedirs('salida',exist_ok=True); json.dump(O,open('salida/beisuni2__sonda.json','w'))
