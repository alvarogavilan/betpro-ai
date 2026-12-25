"""Béisbol universitario: partidos con línea de total (ESPN core), sede y tiempo a la hora del partido (Open-Meteo: previsión archivada y ERA5).
Solo la previsión archivada: pedir también ERA5 agotaba el límite por minuto. Uso: descarga.py <año> <salida.jsonl.gz>. Corre en Actions."""
import gzip,json,sys,time,urllib.request,urllib.parse,datetime as dt
from concurrent.futures import ThreadPoolExecutor
Y=int(sys.argv[1]); OUT=sys.argv[2]; UA={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) research-script'}; SB='https://site.api.espn.com/apis/site/v2/sports/baseball/college-baseball'; CO='https://sports.core.api.espn.com/v2/sports/baseball/leagues/college-baseball'
def get(u,n=5):
    for i in range(n):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=30).read())
        except urllib.error.HTTPError as e:
            if e.code in(400,404): return None
            time.sleep(15*(i+1) if e.code==429 else 2*(i+1))
        except Exception: time.sleep(2*(i+1))
    return None
dias=[dt.date(Y,2,13)+dt.timedelta(days=i) for i in range(135)]
def dia(d):
    o=[]
    for e in (get(f'{SB}/scoreboard?dates={d:%Y%m%d}&limit=400') or {}).get('events') or []:
        c=e['competitions'][0]
        if not ((e.get('status') or {}).get('type') or {}).get('completed'): continue
        eq={t['homeAway']:dict(id=t['team'].get('id'),nom=t['team'].get('displayName'),pts=t.get('score'),lin=[x.get('value') for x in t.get('linescores') or []]) for t in c['competitors']}
        o.append(dict(id=e['id'],t=e['date'],d=str(d),neu=c.get('neutralSite'),sede=c.get('venue'),eq=eq,per=(e['status'].get('period'))))
    return o
def cuota(p):
    q=get(f"{CO}/events/{p['id']}/competitions/{p['id']}/odds"); p['od']=[dict(c=x['provider']['name'],to=x['overUnder'],qu=x.get('underOdds'),qo=x.get('overOdds'),sp=x.get('spread'),mh=(x.get('homeTeamOdds') or {}).get('moneyLine'),ma=(x.get('awayTeamOdds') or {}).get('moneyLine'),op=x.get('open'),cl=x.get('close')) for x in (q or {}).get('items') or [] if x.get('overUnder')]
    return p
with ThreadPoolExecutor(12) as ex:
    P=[p for l in ex.map(dia,dias) for p in l]; P=list({p['id']:p for p in P}.values()); print(Y,'partidos',len(P),flush=True); P=[p for p in ex.map(cuota,P) if p['od']]; print('con total',len(P),flush=True)
    # sede: la del partido o la del equipo local
    eqs={p['eq']['home']['id'] for p in P if not (p['sede'] or {}).get('address')}
    def casa(i):
        j=get(f'{CO}/seasons/{Y}/teams/{i}') or {}; v=j.get('venue') or {}; return i,v if v.get('address') else dict(fullName=v.get('fullName'),address=dict(city=j.get('location')),de='equipo')
    V=dict(ex.map(casa,eqs)); print('sedes por equipo',len(V),sum(1 for v in V.values() if v.get('de')),flush=True)
for p in P:
    if not (p['sede'] or {}).get('address'): p['sede']=dict(V.get(p['eq']['home']['id']) or {},casa=1)
ES=dict(zip('AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'.split(),'Alabama,Alaska,Arizona,Arkansas,California,Colorado,Connecticut,Delaware,Florida,Georgia,Hawaii,Idaho,Illinois,Indiana,Iowa,Kansas,Kentucky,Louisiana,Maine,Maryland,Massachusetts,Michigan,Minnesota,Mississippi,Missouri,Montana,Nebraska,Nevada,New Hampshire,New Jersey,New Mexico,New York,North Carolina,North Dakota,Ohio,Oklahoma,Oregon,Pennsylvania,Rhode Island,South Carolina,South Dakota,Tennessee,Texas,Utah,Vermont,Virginia,Washington,West Virginia,Wisconsin,Wyoming,District of Columbia'.split(',')))
G={}; W={}
def geo(k):
    r=(get('https://geocoding-api.open-meteo.com/v1/search?'+urllib.parse.urlencode(dict(name=k[0],count=20,countryCode='US'))) or {}).get('results') or []; st=ES.get(k[1],k[1]); r=[x for x in r if not st or x.get('admin1')==st]; return k,(r[0]['latitude'],r[0]['longitude'],r[0].get('elevation')) if r else None
ks={((p['sede'].get('address') or {}).get('city'),(p['sede'].get('address') or {}).get('state')) for p in P}-{(None,None)}
with ThreadPoolExecutor(3) as ex: G=dict(ex.map(geo,[k for k in ks if k[0]]))
print('ciudades',len(ks),'situadas',sum(v is not None for v in G.values()),flush=True)
with gzip.open('sin_tiempo_'+OUT,'wt') as f:
    for p in P: f.write(json.dumps(p,separators=(',',':'))+'\n')
import subprocess; subprocess.run(['gh','release','upload','biblioteca-datos','sin_tiempo_'+OUT,'-R',__import__('os').environ.get('GITHUB_REPOSITORY',''),'--clobber'])
HV='temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m'
def tiempo(k,g,ds):
    """previsión solo de los días con partido, agrupados en tramos de hasta 14 días (cada tramo gasta 1 petición del límite)"""
    o={'time':[],**{v:[] for v in HV.split(',')}}; ds=sorted(ds)
    while ds:
        a=ds[0]; b=[d for d in ds if (d-a).days<13]; ds=ds[len(b):]
        j=get(f'https://historical-forecast-api.open-meteo.com/v1/forecast?latitude={g[0]}&longitude={g[1]}&start_date={a}&end_date={b[-1]+dt.timedelta(days=1)}&hourly={HV}&wind_speed_unit=mph&timezone=UTC'); time.sleep(.35)
        for v in o: o[v]+=((j or {}).get('hourly') or {}).get(v) or []
    return {'prev':o if o['time'] else None}
DK={}
for p in P:
    k=((p['sede'].get('address') or {}).get('city'),(p['sede'].get('address') or {}).get('state')); DK.setdefault(k,set()).add(dt.date.fromisoformat(p['t'][:10]))
for n,(k,g) in enumerate(G.items()):
    if g: W[k]=tiempo(k,g,DK[k])
    if n%20==0: print('tiempo',n,'de',len(G),flush=True)
con=0
with gzip.open(OUT,'wt') as f:
    for p in P:
        k=((p['sede'].get('address') or {}).get('city'),(p['sede'].get('address') or {}).get('state')); p['geo']=G.get(k); w=W.get(k) or {}; t=p['t'][:13]+':00'; h=(dt.datetime.fromisoformat(p['t'][:16])+dt.timedelta(minutes=30)); 
        for n,s in w.items():
            if s:
                try: i=s['time'].index(h.strftime('%Y-%m-%dT%H:00')); p[n]={v:s[v][i:i+3] for v in HV.split(',')}
                except ValueError: pass
        con+='prev' in p; f.write(json.dumps(p,separators=(',',':'))+'\n')
print('guardados',len(P),'con previsión',con)
