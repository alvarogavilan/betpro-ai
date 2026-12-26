"""Censo de cuotas en la API pública de ESPN: todas las ligas de todos los deportes, por año.
Uso: censo.py <trozo> <trozos> <salida.jsonl.gz> [minutos]. Corre en Actions. Por liga y año: nº de partidos (lista del API) y,
en una muestra repartida por el año, cuántos traen total, hándicap o ganador con cuota, apertura/cierre y casa."""
import gzip,json,sys,time,urllib.request,urllib.error,collections,datetime as dt
from concurrent.futures import ThreadPoolExecutor
K,N,OUT=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3]; FIN=time.time()+60*float(sys.argv[4] if len(sys.argv)>4 else 38)
UA={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) research-script'}; CO='https://sports.core.api.espn.com/v2/sports'
C=collections.Counter()
def get(u,n=4):
    for i in range(n):
        if time.time()>FIN: return None
        try: C['ok']+=1; return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=25).read())
        except urllib.error.HTTPError as e:
            C[e.code]+=1
            if e.code in(400,404,500): return None
            time.sleep(20*(i+1) if e.code in(403,429) else 2*(i+1))
        except Exception: C['err']+=1; time.sleep(2*(i+1))
    return None
def todos(u):
    o=[]; p=1
    while True:
        j=get(f"{u}{'&' if '?' in u else '?'}limit=1000&page={p}") or {}; o+=[x.get('$ref','') for x in j.get('items') or []]
        if p>=(j.get('pageCount') or 1): return o
        p+=1
fin=lambda r: r.split('?')[0].rstrip('/').split('/')[-1]
SP=[fin(x) for x in todos(CO)]
L=[(s,fin(r)) for s in SP for r in todos(f'{CO}/{s}/leagues')]; L=sorted(set(L))
if K==0: print('deportes',SP,'ligas',len(L),flush=True)
VARIAS={'mma','tennis','golf','racing','boxing','track-and-field'}
def nm(v): return isinstance(v,(int,float))
def mira(s,l,e):
    cs=[e]
    if s in VARIAS:
        cs=[fin(x) for x in todos(f'{CO}/{s}/leagues/{l}/events/{e}/competitions')][:40:13] or [e]
    o=[]
    for c in cs:
        q=(get(f'{CO}/{s}/leagues/{l}/events/{e}/competitions/{c}/odds') or {}).get('items') or []
        q=[x for x in q if 'live' not in ((x.get('provider') or {}).get('name') or '').lower()]
        h=[x.get('homeTeamOdds') or x.get('homeAthleteOdds') or {} for x in q]
        o.append(dict(to=any(nm(x.get('overUnder')) for x in q),toq=any(nm(x.get('overOdds')) for x in q),sp=any(nm(x.get('spread')) for x in q),spq=any(nm(z.get('spreadOdds')) for z in h),
                      ml=any(nm(z.get('moneyLine')) for z in h) or any(((z.get('current') or z.get('close') or {}).get('moneyLine') or {}) for z in h),ap=any(x.get('open') for x in q),ca=[(x.get('provider') or {}).get('name') for x in q]))
    return o
Y1=dt.date.today().year
def liga(x):
    s,l=x; R=[]; vac=0; info=get(f'{CO}/{s}/leagues/{l}') or {}
    for y in range(Y1,2003,-1):
        if time.time()>FIN: return R+[dict(s=s,l=l,corte=y)]
        ev=[fin(r) for r in todos(f'{CO}/{s}/leagues/{l}/events?dates={y}')]
        r=dict(s=s,l=l,nom=info.get('name'),y=y,n=len(ev),m=0)
        if ev:
            k=min(len(ev),24 if len(ev)>=100 else 12); pas=len(ev)/k; m=[z for i in range(k) for z in mira(s,l,ev[int(i*pas+pas/2)])]
            r.update(m=len(m),**{a:sum(z[a] for z in m) for a in('to','toq','sp','spq','ml','ap')},ca=dict(collections.Counter(c for z in m for c in z['ca'])))
            vac=vac+1 if not(r['to'] or r['sp'] or r['ml']) else 0
        R.append(r)
        # seis años seguidos con partidos y sin una sola cuota: se deja de mirar hacia atrás
        if vac>=6: break
    return R
mias=L[K::N]; print('trozo',K,'ligas',len(mias),flush=True); hechas=0
with gzip.open(OUT,'wt') as f, ThreadPoolExecutor(14) as ex:
    for R in ex.map(liga,mias):
        hechas+=1
        for r in R: f.write(json.dumps(r,separators=(',',':'))+'\n')
        f.flush()
        c=[(r['y'],r['n'],r['m'],r['to'],r['sp'],r['ml']) for r in R if r.get('to') or r.get('sp') or r.get('ml')]
        if c: print(R[0]['s'],R[0]['l'],c,flush=True)
print('hechas',hechas,'de',len(mias),dict(C))
