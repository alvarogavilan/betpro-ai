"""Cuotas de jugadores (DraftKings, publicadas por ESPN) de los partidos de los próximos días. Uso: proximos.py <salida.jsonl.gz> [días]"""
import sys,gzip,json,re,time,threading,urllib.request,datetime as dt,concurrent.futures as cf
S='https://site.api.espn.com/apis/site/v2/sports/soccer'; B='https://sports.core.api.espn.com/v2/sports/soccer/leagues'; lk=threading.Lock(); paso=[0.]; T0=time.time(); N=int(sys.argv[2]) if len(sys.argv)>2 else 3
LIG='eng.1 esp.1 ita.1 ger.1 fra.1 uefa.champions uefa.europa uefa.europa.conf eng.2 usa.1 mex.1 ned.1 por.1 esp.2 ita.2 ger.2 fra.2 bel.1 tur.1 sco.1 bra.1 arg.1 gre.1 aus.1 ksa.1 eng.league_cup eng.fa esp.copa_del_rey ita.coppa_italia ger.dfb_pokal fra.coupe_de_france'.split()
def g(u):
    for i in range(4):
        with lk: t=max(time.time(),paso[0]); paso[0]=t+.1
        time.sleep(max(0,t-time.time()))
        try:
            r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'betpro-biblioteca/1.0','Accept-Encoding':'gzip'}),timeout=30); b=r.read(); return json.loads(gzip.decompress(b) if b[:2]==b'\x1f\x8b' else b)
        except Exception as e:
            if getattr(e,'code',0) in (400,403,404): return {}
            time.sleep(2*(i+1))
    return {}
def cuo(z): return {q:((v.get('decimal') or v.get('value')) if isinstance(v,dict) else v) for q,v in z.items()} if isinstance(z,dict) else None
def uno(e):
    l,i,f,n,eq=e; ps=[]; p=1
    while p<12:
        r=g(f'{B}/{l}/events/{i}/competitions/{i}/odds/100/propBets?limit=200&page={p}')
        for y in r.get('items') or []: ps.append(dict(k=(y.get('type') or {}).get('name'),u=y.get('lastUpdated'),a=(re.search(r'/athletes/(\d+)',str((y.get('athlete') or {}).get('$ref'))) or [0,None])[1],current=cuo(y.get('current')),open=cuo(y.get('open'))))
        if p>=(r.get('pageCount') or 1): break
        p+=1
    return dict(ev=i,l=l,f=f,n=n,eq=eq,visto=dt.datetime.now(dt.timezone.utc).isoformat()[:19],ps=ps)
hoy=dt.datetime.now(dt.timezone.utc).date(); ps=[(l,hoy+dt.timedelta(days=d)) for l in LIG for d in range(N)]
with cf.ThreadPoolExecutor(8) as ex, gzip.open(sys.argv[1],'wt') as o:
    E={}
    for (l,_),r in zip(ps,ex.map(lambda x:g(f'{S}/{x[0]}/scoreboard?dates={x[1]:%Y%m%d}&limit=300'),ps)):
        for e in r.get('events') or []:
            if e.get('status',{}).get('type',{}).get('state')=='pre': E[e['id']]=(l,e['id'],e['date'],e['name'],{q['homeAway']:q['team']['id'] for q in e['competitions'][0]['competitors']})
    n=0
    for r in ex.map(uno,E.values()):
        o.write(json.dumps(r,separators=(',',':'),ensure_ascii=False)+'\n'); n+=bool(r['ps']); print(r['f'],r['l'],r['n'],len(r['ps']))
print('partidos',len(E),'con cuotas de jugadores',n,round((time.time()-T0)/60,1),'min')
