"""2026 con la sede buena (partidos2026.json): previsión archivada y la de 1 día antes (Open-Meteo). Corre en Actions; no lleva resultados."""
import json,os,time,urllib.request,urllib.error,datetime as dt
A=os.path.dirname(os.path.abspath(__file__)); G={}; F=0; T0=time.time(); SAL='salida/beisuni2__tiempo26.json'; O=json.load(open(SAL)) if os.path.exists(SAL) else {}; C={}
for i,a,b,t in json.load(open(A+'/partidos2026.json')): G.setdefault((a,b),[]).append((i,dt.datetime.fromisoformat(t)+dt.timedelta(minutes=30)))
V='temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m'
def get(u):
    global F
    for i in range(5):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'research-script'}),timeout=40).read()).get('hourly') or {}
        except urllib.error.HTTPError as e:
            C[e.code]=C.get(e.code,0)+1
            if e.code==429 and C[429]<4: print('429:',e.read()[:200],flush=True)
            if e.code in(400,404): break
            time.sleep(20*(i+1) if e.code==429 else 3)
        except Exception as e: C[type(e).__name__]=C.get(type(e).__name__,0)+1; time.sleep(3)
    F+=1; return {}
os.makedirs('salida',exist_ok=True)
for n,((a,b),xs) in enumerate(G.items()):
    json.dump(O,open(SAL,'w'))
    if n%10==0: print(n,'de',len(G),'sitios',len(O),'partidos',C,round(time.time()-T0),'s',flush=True)
    if time.time()-T0>280*60: break
    if all({'prev','dia1'}<=set(O.get(i,{})) for i,_ in xs): continue
    d=sorted(t.date() for _,t in xs)
    for c,h,vs in(('prev','historical-forecast-api',V),('dia1','previous-runs-api','temperature_2m_previous_day1,wind_speed_10m_previous_day1,wind_direction_10m_previous_day1')):
        w=get(f'https://{h}.open-meteo.com/v1/forecast?latitude={a}&longitude={b}&start_date={d[0]}&end_date={d[-1]+dt.timedelta(days=1)}&hourly={vs}&wind_speed_unit=mph&timezone=UTC'); time.sleep(.5)
        for i,t in xs:
            try: j=w['time'].index(t.strftime('%Y-%m-%dT%H:00'))
            except (KeyError,ValueError): continue
            O.setdefault(i,{})[c]={v:w[v][j:j+3] for v in vs.split(',')}
json.dump(O,open(SAL,'w')); print('partidos',len(O),'fallos',F)
