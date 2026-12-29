"""Corre en Actions. mlb_previa.py meteo  → previsión de 1 y 2 días antes en los 22 campos abiertos, 2024-26 (verano__mlb_previa.json.gz)
mlb_previa.py k0..k3 → velas horarias de las 32 h previas del total de Kalshi en los partidos de mlb_lista.json (sin resultados dentro) (verano__mlb_kalshi_N.jsonl.gz)"""
import sys,os,json,gzip,time,urllib.request,urllib.parse,urllib.error,datetime as dt,zlib,collections
from concurrent.futures import ThreadPoolExecutor
from zoneinfo import ZoneInfo
Q=sys.argv[1]; LI=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'mlb_lista.json'))); ERR=collections.Counter()
def get(u,n=6):
    for i in range(n):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'comite-investigacion/1.0'}),timeout=60).read())
        except urllib.error.HTTPError as e:
            ERR[e.code]+=1
            if e.code in(400,403,404): return None
            time.sleep((20 if 'meteo' in u else 3)*(i+1))
        except Exception as e: ERR[type(e).__name__]+=1; time.sleep(3*(i+1))
if Q=='meteo':
    O={}; H=','.join(f'{v}_previous_day{d}' for d in(1,2) for v in('temperature_2m','wind_speed_10m','wind_direction_10m'))
    for k,(la,lo) in LI['sedes'].items():
        for y in(2024,2025,2026):
            o=collections.defaultdict(list)
            for m in range(3,11):
                a=dt.date(y,m,1); b=dt.date(y,m+1,1)-dt.timedelta(days=1); j=(get(f'https://previous-runs-api.open-meteo.com/v1/forecast?latitude={la}&longitude={lo}&start_date={a}&end_date={b}&hourly={H}&wind_speed_unit=mph&timezone=UTC') or {}).get('hourly') or {}
                for v in j: o[v]+=j[v]
                time.sleep(.5)
            O[f'{k},{y}']=o
        print(k,len(o.get('time',[])),dict(ERR),flush=True)
    json.dump(O,gzip.open('verano__mlb_previa.json.gz','wt'))
else:
    N=int(Q[1]); K='https://api.elections.kalshi.com/trade-api/v2'; M={}
    for p,x in(('/historical/markets',{}),('/markets',{'status':'settled'})):
        c=''
        while 1:
            j=get(f'{K}{p}?'+urllib.parse.urlencode(dict(series_ticker='KXMLBTOTAL',limit=1000,**x,**({'cursor':c} if c else {})))) or {}
            for m in j.get('markets') or []: M[m['ticker']]=(p[1]=='h',m)
            c=j.get('cursor') or ''
            if not c or not j.get('markets'): break
            time.sleep(.15)
    E=collections.defaultdict(list)
    for h,m in M.values(): E[m['event_ticker']].append((h,m))
    f0=collections.Counter(e.split('-')[1][:5] for e in E); print('eventos',len(E),dict(f0),flush=True)
    W={tuple(x) for x in LI['partidos']}; J=[]
    for e in E:
        s=e.split('-')[1]
        try: t=dt.datetime.strptime(s[:7].title()+s[7:11],'%y%b%d%H%M').replace(tzinfo=ZoneInfo('America/New_York'))
        except ValueError: ERR['ticker '+s[:14]]+=1; continue
        if (str(t.date()),s[11:]) in W or any((str(t.date()),s[11:].rstrip('G12'))==w for w in ()): J.append((e,t))
    print('de la lista',len(J),'de',len(W),dict(ERR.most_common(5)),flush=True); J=[x for x in J if zlib.crc32(x[0].encode())%4==N]
    def uno(z):
        e,t=z; t1=int(t.timestamp()); o=[]
        for h,m in E[e]:
            s=m['ticker']; u=f'{K}/historical/markets/{s}/candlesticks' if h else f'{K}/series/KXMLBTOTAL/markets/{s}/candlesticks'
            v=(get(f'{u}?start_ts={t1-32*3600}&end_ts={t1}&period_interval=60') or {}).get('candlesticks') or []
            g=lambda q:(q or {}).get('close_dollars',(q or {}).get('close')); o.append(dict(k=m.get('floor_strike'),y=m.get('result'),v=[[x['end_period_ts'],g(x.get('yes_bid')),g(x.get('yes_ask')),x.get('volume_fp') or x.get('volume')] for x in v]))
        return dict(e=e,t=t1,m=o)
    n=0
    with gzip.open(f'verano__mlb_kalshi_{N}.jsonl.gz','wt') as f, ThreadPoolExecutor(3) as ex:
        for r in ex.map(uno,J): f.write(json.dumps(r,separators=(',',':'))+'\n'); n+=1; (n%50==0) and print(n,dict(ERR),flush=True)
print('fin',dict(ERR))
