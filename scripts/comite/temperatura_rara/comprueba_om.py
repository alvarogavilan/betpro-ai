"""¿Da Open-Meteo (gfs_global, previous_day1) lo mismo que el GFS del examen? Corre en Actions; usa muestra2026.json."""
import json,os,time,urllib.request,datetime as dt
A=os.path.dirname(os.path.abspath(__file__)); M=json.load(open(A+'/muestra2026.json')); D=[]; F=0
for m in M:
    t=dt.datetime.fromisoformat(m['t']); t=(t+dt.timedelta(minutes=30)).replace(minute=0); d=t.strftime('%Y-%m-%d'); u=f"https://previous-runs-api.open-meteo.com/v1/forecast?latitude={m['lat']}&longitude={m['lon']}&hourly=temperature_2m_previous_day1&models=gfs_global&timezone=UTC&start_date={d}&end_date={d}"
    try: h=json.load(urllib.request.urlopen(u,timeout=30))['hourly']; v=h['temperature_2m_previous_day1'][h['time'].index(t.strftime('%Y-%m-%dT%H:00'))]
    except Exception as e: F+=1; print('fallo',str(e)[:80]); v=None
    if v is not None: D.append((v-m['tf'],m['x'],m['x']+v-m['tf']))
    time.sleep(.15)
n=len(D); d=[x[0] for x in D]; mu=sum(d)/n; print('partidos',n,'fallos',F,'diferencia media',round(mu,2),'desv',round((sum((x-mu)**2 for x in d)/n)**.5,2)); a=[x for x in D if x[1]<=-7.8]; b=[x for x in D if x[2]<=-7.8]; print('marcados examen',len(a),'Open-Meteo GFS',len(b),'los dos',sum(x[1]<=-7.8 and x[2]<=-7.8 for x in D))
