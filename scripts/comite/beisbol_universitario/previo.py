"""Temperatura prevista 1 y 2 días ANTES (previous-runs de Open-Meteo) de los partidos con ≤ 17 °C. Corre en Actions.
Uso: previo.py <salida.json> <beisuni__*.jsonl.gz…> → {id: [t_dia1, t_dia2]}"""
import gzip,json,sys,time,urllib.request,urllib.error,datetime as dt
from concurrent.futures import ThreadPoolExecutor
H='temperature_2m_previous_day1,temperature_2m_previous_day2'; G={}; O={}; F=[0,0]
for f in sys.argv[2:]:
    for l in gzip.open(f,'rt'):
        g=json.loads(l); t=[x for x in ((g.get('prev') or {}).get('temperature_2m') or []) if x is not None]
        if g.get('geo') and t and sum(t)/len(t)<=17 and g['d']>='2024-01-20': G.setdefault(tuple(g['geo'][:2]),[]).append((g['id'],dt.datetime.fromisoformat(g['t'][:16])+dt.timedelta(minutes=30)))
print('sedes',len(G),'partidos',sum(map(len,G.values())),flush=True)
def get(u):
    for i in range(6):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'research-script'}),timeout=40).read())
        except urllib.error.HTTPError as e:
            if e.code in(400,404): F[1]+=1; return None
            time.sleep(20*(i+1) if e.code==429 else 3)
        except Exception: time.sleep(3)
    F[1]+=1
def sede(k):
    xs=sorted(G[k],key=lambda x:x[1])
    while xs:
        a=xs[0][1].date(); b=[x for x in xs if (x[1].date()-a).days<13]; xs=xs[len(b):]
        h=(get(f'https://previous-runs-api.open-meteo.com/v1/forecast?latitude={k[0]}&longitude={k[1]}&start_date={a}&end_date={b[-1][1].date()+dt.timedelta(days=1)}&hourly={H}&timezone=UTC') or {}).get('hourly') or {}; F[0]+=1; time.sleep(.3)
        for i,t in b:
            try: j=h['time'].index(t.strftime('%Y-%m-%dT%H:00'))
            except (KeyError,ValueError): continue
            O[i]=[(lambda v:round(sum(v)/len(v),1) if v else None)([x for x in h[c][j:j+3] if x is not None]) for c in H.split(',')]
with ThreadPoolExecutor(3) as ex: list(ex.map(sede,G))
json.dump(O,open(sys.argv[1],'w')); print('con previsión',len(O),'peticiones y fallos',F)
