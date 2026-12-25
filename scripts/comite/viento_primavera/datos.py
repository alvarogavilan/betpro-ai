import sys,json,re,time,threading,urllib.request,urllib.parse,statistics as st,concurrent.futures as cf
lk=threading.Lock(); paso=[0.]
def g(u):
    for i in range(5):
        with lk: t=max(time.time(),paso[0]); paso[0]=t+.07
        time.sleep(max(0,t-time.time()))
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'betpro-biblioteca/1.0'}),timeout=40).read())
        except Exception as e:
            if getattr(e,'code',0) in (400,403,404): return {}
            time.sleep(3*(i+1))
    return {}
S='https://site.api.espn.com/apis/site/v2/sports/football'; B='https://sports.core.api.espn.com/v2/sports/football/leagues'; E={}
import datetime as dt; from collections import Counter
def dias(a,b,sem): a,b=dt.date.fromisoformat(a),dt.date.fromisoformat(b); return [f'{a+dt.timedelta(k):%Y%m%d}' for k in range((b-a).days+1) if (a+dt.timedelta(k)).weekday() in sem]
F=[('nfl',d) for y in range(2010,2027) for d in dias(f'{y}-08-01',f'{y}-09-08',range(7))]+[(l,d) for l,y,m in (('aaf',2019,'02'),('xfl',2020,'02'),('usfl',2022,'04'),('usfl',2023,'04'),('xfl',2023,'02'),('ufl',2024,'03'),('ufl',2025,'03'),('ufl',2026,'03')) for d in dias(f'{y}-{m}-01',f'{y}-07-10',(0,3,4,5,6))]
N=Counter()
with cf.ThreadPoolExecutor(10) as ex:
    for (l,d),r in zip(F,ex.map(lambda x:g(f'{S}/{x[0]}/scoreboard?dates={x[1]}&limit=500'),F)):
        n=0
        for e in r.get('events') or []:
            c=e['competitions'][0]
            if not e['status']['type'].get('completed') or (l=='nfl' and (e.get('season') or {}).get('type')!=1): continue
            v=c.get('venue') or {}; a=v.get('address') or {}; p=[int(float(q.get('score') or 0)) for q in c['competitors']]
            if sum(p)>0: E[e['id']]=dict(l=l,id=e['id'],f=e['date'],n=e['name'],pts=sum(p),campo=v.get('fullName'),ci=a.get('city'),es=a.get('state'),dentro=v.get('indoor')); n+=1
        N[l,d[:4]]+=n
print(dict(N))
def cuota(e):
    o=g(f"{B}/{e['l']}/events/{e['id']}/competitions/{e['id']}/odds?limit=50"); T=[]
    for x in o.get('items') or []:
        if 'live' in x['provider']['name'].lower(): continue
        f=lambda z:next((float(m.group()) for v in [((x.get(z) or {}).get('total') or {})] for m in [re.search(r'\d+(\.\d+)?',str(v.get('alternateDisplayValue') or v.get('american') or v.get('displayValue') or ''))] if m),None)
        T.append((x['provider']['name'],x.get('overUnder'),x.get('underOdds'),f('open'),f('close')))
    e['cu']=T; return e
geo={}
def lugar(e):
    k=(e['ci'],e['es'])
    if k not in geo:
        r=(g('https://geocoding-api.open-meteo.com/v1/search?count=10&name='+urllib.parse.quote(e['ci'])) if e['ci'] else {}).get('results') or []
        ES=dict(AL='Alabama',AZ='Arizona',CA='California',CO='Colorado',FL='Florida',GA='Georgia',IL='Illinois',IN='Indiana',LA='Louisiana',MA='Massachusetts',MD='Maryland',MI='Michigan',MN='Minnesota',MO='Missouri',NC='North Carolina',NJ='New Jersey',NV='Nevada',NY='New York',OH='Ohio',PA='Pennsylvania',TN='Tennessee',TX='Texas',UT='Utah',WA='Washington',WI='Wisconsin',DC='District of Columbia',KY='Kentucky')
        q=[x for x in r if x.get('admin1')==ES.get(e['es'],e['es'])] or ([] if e['es'] in ES else r); geo[k]=(q[0]['latitude'],q[0]['longitude']) if q else None
    return geo[k]
def viento(e):
    p=lugar(e); d=e['f'][:10]; h=e['f'][:13]+':00'
    if not p: return e
    import datetime as dt; d2=(dt.date.fromisoformat(d)+dt.timedelta(1)).isoformat()
    for k,b in (('era','https://archive-api.open-meteo.com/v1/archive'),)+((('prev','https://historical-forecast-api.open-meteo.com/v1/forecast'),) if d>='2022' else ()):
        r=g(f'{b}?latitude={p[0]}&longitude={p[1]}&start_date={d}&end_date={d2}&hourly=wind_speed_10m,precipitation&wind_speed_unit=mph&timezone=UTC').get('hourly') or {}
        if h in (r.get('time') or []): i=r['time'].index(h); e[k]=r['wind_speed_10m'][i]; e[k+'3']=r['wind_speed_10m'][i:i+3]
    return e
with cf.ThreadPoolExecutor(6) as ex:
    L=list(ex.map(cuota,E.values())); con=[e for e in L if any(c[1] for c in e['cu'])]; print('partidos',len(L),'con total',len(con))
    for e in con[:3]: print(e)
    for e in con:
        if not e['dentro']: lugar(e)
    con=list(ex.map(viento,[e for e in con if not e['dentro']]))
print('al aire libre',len(con),'con viento',sum('era' in e for e in con),'sin sitio',{(e['ci'],e['es']) for e in con if 'era' not in e})
json.dump(con,open(sys.argv[1],'w'))
