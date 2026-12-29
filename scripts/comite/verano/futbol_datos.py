"""Fútbol de ligas de verano y americanas: partidos, marcador (90 min), sede, árbitro y cuotas de total/hándicap de ESPN. Corre en Actions.
Uso: futbol_datos.py <liga,liga,…>  → verano__fut_<primera liga>.jsonl.gz"""
import json,gzip,time,sys,urllib.request,urllib.error,datetime as dt,collections
from concurrent.futures import ThreadPoolExecutor
UA={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) research-script'}; ERR=collections.Counter(); T0=time.time(); LG=sys.argv[1].split(',')
def get(u,n=4):
    for i in range(n):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=30).read())
        except urllib.error.HTTPError as e:
            ERR[e.code]+=1
            if e.code in(400,404): return None
            time.sleep(15*(i+1) if e.code==429 else 2*(i+1))
        except Exception as e: ERR[type(e).__name__]+=1; time.sleep(2*(i+1))
def am(x): return ((x or {}).get('american') if isinstance(x,dict) else x)
def lin(x):
    h,a=x.get('homeTeamOdds') or {},x.get('awayTeamOdds') or {}; o=dict(c=(x.get('provider') or {}).get('name'),to=x.get('overUnder'),qo=x.get('overOdds'),qu=x.get('underOdds'),sp=x.get('spread'),qh=h.get('spreadOdds'),qa=a.get('spreadOdds'),mh=h.get('moneyLine'),ma=a.get('moneyLine'),md=(x.get('drawOdds') or {}).get('moneyLine'))
    for k in('open','close'):
        g=x.get(k) or {}; o[k]=dict(to=am(g.get('total')),qo=am(g.get('over')),qu=am(g.get('under')),sh=am((h.get(k) or {}).get('pointSpread')),sa=am((a.get(k) or {}).get('pointSpread')),qh=am((h.get(k) or {}).get('spread')),qa=am((a.get(k) or {}).get('spread')),mh=am((h.get(k) or {}).get('moneyLine')),ma=am((a.get(k) or {}).get('moneyLine')))
    return o
def tramo(z):
    l,a,b=z; j=get(f'https://site.api.espn.com/apis/site/v2/sports/soccer/{l}/scoreboard?dates={a:%Y%m%d}-{b:%Y%m%d}&limit=300') or {}; ev=j.get('events') or []
    if not ev or len(ev)>=95:   # por si el intervalo falla o viene cortado: día a día
        ev=[e for k in range((b-a).days+1) for e in (get(f'https://site.api.espn.com/apis/site/v2/sports/soccer/{l}/scoreboard?dates={a+dt.timedelta(days=k):%Y%m%d}&limit=300') or {}).get('events') or []]
    o=[]
    for e in ev:
        c=e['competitions'][0]; st=(e.get('status') or c.get('status') or {}).get('type') or {}
        if not st.get('completed'): continue
        t={q['homeAway']:dict(id=q['team'].get('id'),nom=q['team'].get('displayName'),g=q.get('score'),lin=[v.get('value') for v in q.get('linescores') or []]) for q in c['competitors']}
        o.append(dict(id=e['id'],l=l,t=e['date'],est=st.get('name'),neu=c.get('neutralSite'),sede=c.get('venue'),eq=t))
    return o
def cuota(p):
    b=f"https://sports.core.api.espn.com/v2/sports/soccer/leagues/{p['l']}/events/{p['id']}/competitions/{p['id']}"
    p['od']=[lin(x) for x in (get(b+'/odds?limit=50') or {}).get('items') or [] if 'ive' not in ((x.get('provider') or {}).get('name') or '')]
    if p['od']: p['arb']=[x.get('displayName') for x in (get(b+'/officials') or {}).get('items') or [] if ((x.get('position') or {}).get('name') or '') in('Referee','')] 
    return p
Z=[(l,a,min(a+dt.timedelta(days=13),dt.date(2026,12,28))) for l in LG for a in [dt.date(2021,1,1)+dt.timedelta(days=14*i) for i in range(157)] if a<=dt.date(2026,12,28)]
with ThreadPoolExecutor(12) as ex:
    P=list({p['id']:p for o in ex.map(tramo,Z) for p in o}.values()); print('partidos',collections.Counter((p['l'],p['t'][:4]) for p in P),round(time.time()-T0),flush=True); n=0
    with gzip.open(f'verano__fut_{LG[0]}.jsonl.gz','wt') as f:
        for p in ex.map(cuota,P):
            f.write(json.dumps(p,separators=(',',':'),ensure_ascii=False)+'\n'); n+=bool(p['od'])
print('con cuotas',n,'de',len(P),dict(ERR),round(time.time()-T0))
