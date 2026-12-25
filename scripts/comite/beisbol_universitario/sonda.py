"""¿Hay línea de total histórica en ESPN para béisbol universitario (y otros deportes al aire libre poco vigilados)? Solo cuenta; corre en Actions."""
import json,urllib.request,datetime as dt
from concurrent.futures import ThreadPoolExecutor
UA={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) research-script'}
def get(u):
    for _ in range(3):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=25).read())
        except Exception as e: err=e
    return None
def dia(a):
    sp,lg,d,ex=a; j=get(f'https://site.api.espn.com/apis/site/v2/sports/{sp}/{lg}/scoreboard?dates={d:%Y%m%d}&limit=400{ex}') or {}; ev=j.get('events') or []; n=t=0; casas=set(); ej=None; cl=0
    def o(e): return e,get(f'https://sports.core.api.espn.com/v2/sports/{sp}/leagues/{lg}/events/{e["id"]}/competitions/{e["id"]}/odds')
    with ThreadPoolExecutor(6) as ex2:
        for e,q in ex2.map(o,ev[:60]):
            n+=1; it=[x for x in (q or {}).get('items') or [] if x.get('overUnder')]
            if it: t+=1; casas|={x['provider']['name'] for x in it}; cl+=any((x.get('close') or {}).get('total') or (x.get('close') or {}).get('under') for x in it); ej=ej or (e.get('name'),it[0].get('overUnder'),it[0].get('underOdds'),((e['competitions'][0].get('venue') or {}).get('fullName')),(e['competitions'][0].get('venue') or {}).get('address'))
    return lg,str(d),len(ev),n,t,cl,sorted(casas)[:5],ej
T=[('baseball','college-baseball',dt.date(y,m,d),'') for y in(2019,2021,2022,2023,2024,2025,2026) for m,d in((3,10),(4,14),(5,12))]
T+=[('baseball','college-softball',dt.date(y,4,14),'') for y in(2024,2025,2026)]+[('lacrosse','mens-college-lacrosse',dt.date(y,4,13),'') for y in(2024,2025,2026)]+[('lacrosse','pll',dt.date(y,7,12),'') for y in(2024,2025,2026)]
T+=[('baseball',l,dt.date(2026,m,d),'') for l in('world-baseball-classic','dominican-winter-league','mexican-winter-league','caribbean-series') for m,d in((1,10),(3,10))]
for a in T: print(*dia(a),flush=True)
