"""¿Da Open-Meteo (gfs_global, previous_day1) lo mismo que el GFS del examen? Corre en Actions; usa muestra2026.json. Varias sedes por petición."""
import json,os,time,urllib.request,datetime as dt
from collections import defaultdict
A=os.path.dirname(os.path.abspath(__file__)); M=json.load(open(A+'/muestra2026.json')); G=defaultdict(list); D=[]; F=0; t0=time.time()
for m in M: t=dt.datetime.fromisoformat(m['t'])+dt.timedelta(minutes=30); m['h']=t.strftime('%Y-%m-%dT%H:00'); G[m['h'][:10]].append(m)
for d,x in sorted(G.items()):
    if time.time()-t0>400: print('corto por tiempo'); break
    u="https://previous-runs-api.open-meteo.com/v1/forecast?latitude="+','.join(str(m['lat']) for m in x)+"&longitude="+','.join(str(m['lon']) for m in x)+f"&hourly=temperature_2m_previous_day1&models=gfs_global&timezone=UTC&start_date={d}&end_date={d}"
    for k in range(3):
        try: r=json.load(urllib.request.urlopen(u,timeout=12)); break
        except Exception as e: r=None; print('fallo',d,len(x),str(e)[:80],flush=True); time.sleep(2)
    if r is None: F+=len(x); continue
    for m,z in zip(x,r if isinstance(r,list) else [r]):
        h=z['hourly']; v=h['temperature_2m_previous_day1'][h['time'].index(m['h'])]
        if v is None: F+=1
        else: D.append((v-m['tf'],m['x'],m['x']+v-m['tf']))
n=len(D); d=[x[0] for x in D]; mu=sum(d)/max(n,1); print('partidos',n,'fallos',F,'diferencia media',round(mu,2),'desv',round((sum((x-mu)**2 for x in d)/max(n,1))**.5,2),'segundos',round(time.time()-t0)); print('marcados examen',sum(x[1]<=-7.8 for x in D),'Open-Meteo GFS',sum(x[2]<=-7.8 for x in D),'los dos',sum(x[1]<=-7.8 and x[2]<=-7.8 for x in D))
