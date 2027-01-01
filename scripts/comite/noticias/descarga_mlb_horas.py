"""MLB: a qué hora se publicó cada alineación y cada cambio de abridor, y precio de Kalshi minuto a minuto. Corre en GitHub Actions. Solo datos públicos; no envía nada.
Uso: descarga_mlb_horas.py sonda            → 6 partidos, enseña si hay estados de ANTES del partido y cuántos
     descarga_mlb_horas.py horas  2026 k N  → horas_2026_k.jsonl.gz (trozo k de N)
     descarga_mlb_horas.py precio 2026 k N  → precio_2026_k.jsonl.gz (KXMLBGAME y KXMLBTOTAL, 1 min desde T−6 h)
403 o 404: no se insiste. 429: se espera; al tercero seguido el programa para."""
import sys,json,gzip,time,zlib,datetime as dt,urllib.request,urllib.error,urllib.parse,collections
from concurrent.futures import ThreadPoolExecutor
from zoneinfo import ZoneInfo
A='https://statsapi.mlb.com/api'; K='https://api.elections.kalshi.com/trade-api/v2'; ERR=collections.Counter(); seg429=[0]; UTC=dt.timezone.utc
CAMPOS='metaData,timeStamp,gameData,datetime,dateTime,status,abstractGameState,probablePitchers,away,home,id,liveData,boxscore,teams,battingOrder'
def get(u,n=5):
    for i in range(n):
        if seg429[0]>=3: raise SystemExit('demasiados 429: se para')
        try: r=json.loads(urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'comite-investigacion/1.0'}),timeout=60).read()); seg429[0]=0; time.sleep(.1); return r
        except urllib.error.HTTPError as e:
            ERR[e.code]+=1
            if e.code==429: seg429[0]+=1; time.sleep(30*(i+1)); continue
            if e.code<500: return None
            time.sleep(3*(i+1))
        except Exception as e: ERR[type(e).__name__]+=1; time.sleep(3*(i+1))
def partidos(y):
    d=get(f'{A}/v1/schedule?sportId=1&season={y}&gameType=R&startDate={y}-03-01&endDate={y}-10-10&fields=dates,games,gamePk,gameDate,officialDate,doubleHeader,gameNumber,status,codedGameState,teams,away,home,team,id,score') or {}
    return [g for x in d.get('dates',[]) for g in x.get('games',[]) if g['status'].get('codedGameState')=='F']
iso=lambda s:dt.datetime.fromisoformat(s.replace('Z','+00:00')); cod=lambda t:t.strftime('%Y%m%d_%H%M%S'); leer=lambda s:dt.datetime.strptime(s,'%Y%m%d_%H%M%S').replace(tzinfo=UTC)
def estado(pk,s):
    d=get(f'{A}/v1.1/game/{pk}/feed/live?timecode={s}&fields={CAMPOS}')
    if not d: return None
    p=(d.get('gameData') or {}).get('probablePitchers') or {}; t=((d.get('liveData') or {}).get('boxscore') or {}).get('teams') or {}
    return dict(ab=[(p.get(l) or {}).get('id') for l in('away','home')],al=[(t.get(l) or {}).get('battingOrder') or [] for l in('away','home')])
def horas(g):
    pk=g['gamePk']; T=iso(g['gameDate']); ts=get(f'{A}/v1.1/game/{pk}/feed/live/timestamps') or []; ts=sorted(s for s in ts if T-dt.timedelta(hours=36)<=leer(s)<=T)
    r=dict(pk=pk,t=g['gameDate'],d=g['officialDate'],dh=g.get('doubleHeader'),n=g.get('gameNumber'),eq=[g['teams'][l]['team']['id'] for l in('away','home')],car=[g['teams'][l].get('score') for l in('away','home')],nts=len(ts),ini=ts[0] if ts else None,cam=[],ali=[None,None])
    if not ts: return r
    E={}; e=lambda i:E.setdefault(i,estado(pk,ts[i])); n=len(ts)
    def parte(i,j,f):                       # todos los cambios de f entre los estados i y j, por bisección
        a,b=e(i),e(j)
        if not a or not b or f(a)==f(b): return []
        if j-i==1: return [(ts[j],f(a),f(b))]
        m=(i+j)//2; return parte(i,m,f)+parte(m,j,f)
    for l in(0,1):
        r['cam']+=[[l,*c] for c in parte(0,n-1,lambda z:z['ab'][l])]
        c=parte(0,n-1,lambda z:tuple(z['al'][l])); e0=e(0)
        r['ali'][l]=[[ts[0],e0['al'][l]]]*bool(e0 and e0['al'][l])+[[h,list(b)] for h,_,b in c if len(b)==9]
    r['ab0'],r['abf']=(e(0) or {}).get('ab'),(e(n-1) or {}).get('ab'); return r
def mercados(s):
    M={}
    for p,x in(('/historical/markets',{}),('/markets',{'status':'settled'})):
        c=''
        while 1:
            j=get(f'{K}{p}?'+urllib.parse.urlencode(dict(series_ticker=s,limit=1000,**x,**({'cursor':c} if c else {})))) or {}
            for m in j.get('markets') or []: M[m['ticker']]=(p[1]=='h',m)
            c=j.get('cursor') or ''
            if not c or not j.get('markets'): break
    return M
def precio(z):
    s,h,m=z; e=m['event_ticker'].split('-')[1]
    try: t=int(dt.datetime.strptime(e[:7].title()+e[7:11],'%y%b%d%H%M').replace(tzinfo=ZoneInfo('America/New_York')).timestamp())
    except ValueError: ERR['ticker']+=1; return None
    k=m['ticker']; u=f'{K}/historical/markets/{k}/candlesticks' if h else f'{K}/series/{s}/markets/{k}/candlesticks'; g=lambda q:(q or {}).get('close_dollars',(q or {}).get('close')); v=[]; ult=None
    for x in(get(f'{u}?start_ts={t-6*3600}&end_ts={t}&period_interval=1') or {}).get('candlesticks') or []:
        w=[g(x.get('yes_bid')),g(x.get('yes_ask'))]
        if w!=ult: v.append([x['end_period_ts'],*w]); ult=w
    return dict(k=k,e=e,t=t,f=m.get('floor_strike'),y=m.get('result'),v=v)
if __name__=='__main__':
    q=sys.argv[1]
    if q=='sonda':
        for y in(2025,2026):
            G=partidos(y); print(y,'partidos',len(G))
            for g in G[len(G)//3::max(1,len(G)//3)][:3]: r=horas(g); print({k:r[k] for k in('pk','t','nts','ini','cam','ab0','abf')},'hora de alineación',[a[0][0] if a else None for a in r['ali']],flush=True)
    else:
        y,k,N=map(int,sys.argv[2:5])
        if q=='horas': J=[g for g in partidos(y) if g['gamePk']%N==k]; f=horas
        else: J=[(s,h,m) for s in('KXMLBGAME','KXMLBTOTAL') for h,m in mercados(s).values() if m['event_ticker'].split('-')[1][:2]==str(y)[2:] and zlib.crc32(m['event_ticker'].split('-')[1].encode())%N==k]; f=precio
        print(q,y,k,N,'tareas',len(J),flush=True); n=0
        with gzip.open(f'{q}_{y}_{k}.jsonl.gz','wt') as o, ThreadPoolExecutor(3) as ex:
            for r in ex.map(f,J):
                if r: o.write(json.dumps(r,separators=(',',':'))+'\n')
                n+=1
                if n%200==0: print(n,dict(ERR),flush=True)
    print('fin',dict(ERR))
