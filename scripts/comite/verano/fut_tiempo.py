"""Corre en Actions: previsión archivada (Open-Meteo) en la sede y hora de cada partido con cuota. fut_tiempo.py <trozo 0-7> → verano__futt_N.json.gz {id:[{var:[h0,h1,h2]}]}
Las sedes son las revisadas de sedes_ok.json (ciudad|país → lat, lon, altitud)."""
import sys,os,json,gzip,time; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from sedes_clave import *
import urllib.request,urllib.error,datetime as dt,zlib,collections
N=int(sys.argv[1]); S=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'sedes_ok.json'))); ERR=collections.Counter(); T0=time.time(); B='https://github.com/alvarogavilan/betpro-ai/releases/download/biblioteca-datos/verano__fut_'
def get(u,n=6):
    for i in range(n):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'comite-investigacion/1.0'}),timeout=12).read())
        except urllib.error.HTTPError as e:
            ERR[e.code]+=1
            if e.code in(400,404): return None
            time.sleep(25*(i+1) if e.code==429 else 4)
        except Exception as e: ERR[type(e).__name__]+=1; time.sleep(1+i)
G=collections.defaultdict(list)
for f in 'arg.1 aut.1 bra.1 col.1 jpn.1 mex.1 usa.1 chi.1'.split():
    for l in gzip.decompress(urllib.request.urlopen(B+f+'.jsonl.gz',timeout=90).read()).decode().splitlines():
        p=json.loads(l); k,xy=clave(p); xy and S.setdefault(k,list(xy))
        if k in S and p['t'][:4]>='2021' and any(o['to'] and o['qo'] and o['qu'] for o in p['od']) and zlib.crc32(k.encode())%8==N: G[k].append((p['t'],p['id']))
V='temperature_2m,apparent_temperature,dew_point_2m,precipitation,wind_speed_10m,wind_gusts_10m'; O={}; EL={}; n=0; F=f'verano__futt_{N}.json.gz'
try: X=json.loads(gzip.decompress(urllib.request.urlopen(B.replace('verano__fut_',F),timeout=60).read())); O,EL=X['t'],X['el']
except Exception as e: print('sin parcial',e)
G={k:[x for x in L if x[1] not in O] for k,L in G.items()}; guarda=lambda:json.dump(dict(t=O,el=EL),gzip.open(F,'wt')); print('sedes',len(G),'partidos',sum(map(len,G.values())),flush=True)
for k,L in G.items():
    L.sort()
    while L and time.time()-T0<2250:
        a=dt.date.fromisoformat(L[0][0][:10]); b=[x for x in L if (dt.date.fromisoformat(x[0][:10])-a).days<100]; L=L[len(b):]
        J=(get(f'https://historical-forecast-api.open-meteo.com/v1/forecast?latitude={S[k][0]}&longitude={S[k][1]}&start_date={a}&end_date={dt.date.fromisoformat(b[-1][0][:10])+dt.timedelta(days=1)}&hourly={V}&timezone=UTC') or {}); h=J.get('hourly') or {}; EL[k]=J.get('elevation',EL.get(k)); n+=1; time.sleep(.3); ix={t:i for i,t in enumerate(h.get('time') or [])}
        for t,i in b:
            q=(dt.datetime.fromisoformat(t[:16])+dt.timedelta(minutes=15)).strftime('%Y-%m-%dT%H:00')
            if q in ix: O[i]={v:h[v][ix[q]:ix[q]+3] for v in V.split(',')}
        if n%25==0: guarda(); print(n,len(O),dict(ERR),round(time.time()-T0),flush=True)
        if time.time()-T0>2250: break
guarda(); print('fin',len(O),dict(ERR))
