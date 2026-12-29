"""Sondeo lento (1 petición por segundo) de las formas de pedir partidos a ESPN. Escribe código y cuerpo del error."""
import gzip,json,sys,time,urllib.request,urllib.error
UA={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) research-script'}; S='https://site.api.espn.com/apis/site/v2/sports/soccer/'; C='https://sports.core.api.espn.com/v2/sports/soccer/leagues/'
U=[S+'eng.1/scoreboard?dates=20240302-20240315&limit=300',S+'eng.1/scoreboard?dates=20240302&limit=300',S+'eng.1/scoreboard?dates=20240302',S+'eng.1/scoreboard?dates=20240302-20240315',S+'eng.1/scoreboard?dates=202403',S+'eng.1/scoreboard?dates=2024&limit=900',S+'eng.1/scoreboard?dates=20240302&limit=900',S+'hon.1/scoreboard?dates=20240302-20240315&limit=100',S+'eng.1/scoreboard',
   C+'eng.1/events?dates=20240302-20240315&limit=100',C+'eng.1/events?dates=2024&limit=5',C+'eng.1/events/671270',C+'eng.1/events/671270/competitions/671270/odds',C+'eng.1/events/671270/competitions/671270/competitors']
with gzip.open(sys.argv[3],'wt') as f:
    for u in U:
        try: b=urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=30).read(); c=200; j=json.loads(b); t=(f"events {len(j['events'])}" if 'events' in j else f"items {len(j.get('items') or [])} count {j.get('count')} claves {list(j)[:14]}")
        except urllib.error.HTTPError as e: c=e.code; t=e.read()[:300].decode(errors='replace')+' | '+str({k:v for k,v in e.headers.items() if k.lower() in('server','x-cache','retry-after','content-type')})
        except Exception as e: c=0; t=repr(e)
        print(c,u.split('/sports/')[1],'→',t,flush=True); f.write(json.dumps([c,u,t])+'\n'); time.sleep(1)
