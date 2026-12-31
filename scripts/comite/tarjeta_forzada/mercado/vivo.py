"""Solo descarga: ¿hay cuota de tarjeta por jugador EN DIRECTO en ESPN (DraftKings), Smarkets, Kalshi o Polymarket? Uso: vivo.py <dir salida> <minutos>"""
import sys,gzip,json,re,time,os,threading,urllib.request,urllib.error,datetime as dt,concurrent.futures as cf
OUT,MIN=sys.argv[1],float(sys.argv[2]); os.makedirs(OUT,exist_ok=True); T0=time.time(); lk=threading.Lock(); paso=[0.]
S='https://site.api.espn.com/apis/site/v2/sports/soccer'; B='https://sports.core.api.espn.com/v2/sports/soccer/leagues'; SM='https://api.smarkets.com/v3'; K='https://api.elections.kalshi.com/trade-api/v2'; G='https://gamma-api.polymarket.com'
LIG='eng.1 esp.1 ita.1 ger.1 fra.1 uefa.champions uefa.europa uefa.europa.conf eng.2 eng.3 usa.1 mex.1 ned.1 por.1 esp.2 ita.2 ger.2 fra.2 bel.1 tur.1 sco.1 bra.1 arg.1 gre.1 aus.1 ksa.1 eng.league_cup eng.fa esp.copa_del_rey esp.super_cup ita.coppa_italia ita.super_cup ger.dfb_pokal fra.coupe_de_france por.taca.portugal caf.nations'.split()
def g(u):
    for i in range(3):
        with lk: t=max(time.time(),paso[0]); paso[0]=t+.12
        time.sleep(max(0,t-time.time()))
        try:
            r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'betpro-biblioteca/1.0','Accept-Encoding':'gzip'}),timeout=25); b=r.read(); return json.loads(gzip.decompress(b) if b[:2]==b'\x1f\x8b' else b)
        except urllib.error.HTTPError as e:
            if e.code in(400,401,403,404,429): return {'_err':e.code}
            time.sleep(1+i)
        except Exception: time.sleep(1+i)
    return {'_err':'red'}
def props(l,i,pv):
    o=[]; p=1
    while p<12:
        r=g(f'{B}/{l}/events/{i}/competitions/{i}/odds/{pv}/propBets?limit=200&page={p}')
        for y in r.get('items') or []: o.append(dict(k=(y.get('type') or {}).get('name'),u=y.get('lastUpdated'),a=(re.search(r'/athletes/(\d+)',str((y.get('athlete') or {}).get('$ref'))) or [0,None])[1],c=y.get('current'),o=y.get('open')))
        if p>=(r.get('pageCount') or 1): return o,r.get('_err')
        p+=1
    return o,None
hoy=dt.datetime.now(dt.timezone.utc); sal=gzip.open(f'{OUT}/tarj_vivo_{hoy:%Y%m%dT%H%M}.jsonl.gz','wt')
def w(d): d['t']=dt.datetime.now(dt.timezone.utc).isoformat()[:19]; sal.write(json.dumps(d,ensure_ascii=False,separators=(',',':'))+'\n'); sal.flush()
# 1) Kalshi y Polymarket: ¿existe el mercado?
r=g(K+'/series?category=Sports'); ss=r.get('series') or []; q=[(x['ticker'],x['title']) for x in ss if re.search(r'card|book(ed|ing)|yellow|caution',x.get('title','')+x.get('ticker',''),re.I)]; soc=[(x['ticker'],x['title']) for x in ss if 'Soccer' in (x.get('tags') or [])]
print('KALSHI series deporte',len(ss),r.get('_err'),'· tarjetas:',q); print('KALSHI fútbol',len(soc),soc[:400]); w(dict(q='kalshi',tarj=q,soc=soc))
for z in('yellow card','booked','to be booked','red card','cards LaLiga','player cards soccer'):
    r=g(G+'/public-search?q='+z.replace(' ','%20')+'&limit_per_type=20'); e=[(x.get('title'),x.get('endDate'),x.get('closed'),round(float(x.get('volume') or 0))) for x in r.get('events') or []]; print('POLY',z,r.get('_err'),e); w(dict(q='poly',z=z,e=e))
# 2) partidos en juego
def vuelta(n):
    d0=dt.datetime.now(dt.timezone.utc); E=[]
    with cf.ThreadPoolExecutor(8) as ex:
        LD=[(l,d) for l in LIG for d in((0,-1) if d0.hour<6 else (0,))]
        for (l,_),r in zip(LD,ex.map(lambda x:g(f'{S}/{x[0]}/scoreboard?dates={d0+dt.timedelta(days=x[1]):%Y%m%d}&limit=300'),LD)):
            for e in r.get('events') or []:
                st=e.get('status',{}); f=dt.datetime.fromisoformat(e['date'].replace('Z','+00:00')); ft=(f-d0).total_seconds()/60
                if st.get('type',{}).get('state')=='in' or 0<ft<60 or (st.get('type',{}).get('state')=='post' and -150<ft): E.append((l,e['id'],e['name'],st.get('type',{}).get('state'),st.get('displayClock')))
    for l,i,nom,es,rel in dict.fromkeys(E):
        od=g(f'{B}/{l}/events/{i}/competitions/{i}/odds?limit=50'); pv={}
        for x in od.get('items') or []:
            m=re.search(r'/odds/(\d+)',str(x.get('$ref'))); p=x.get('provider') or {}; pv[str(p.get('id') or (m and m[1]))]=p.get('name')
        fila=dict(q='espn',l=l,ev=i,n=nom,es=es,rel=rel,pv=pv,crudo=[{k:x.get(k) for k in('provider','moneylineWinner','overUnder','overOdds','homeTeamOdds','current','open','close')} for x in od.get('items') or []] if n%3==0 else None,props={})
        for v in dict.fromkeys([*pv,'100','200']):
            o,er=props(l,i,v); t=[x for x in o if x['k']=='To Receive a Card']; fila['props'][v]=dict(n=len(o),er=er,tarj=t,uu=sorted({x['u'] for x in o if x['u']})[-3:],tipos=sorted({x['k'] for x in o if x['k']}) if n==0 else None)
        if n%2==0:
            su=g(f'{S}/{l}/summary?event={i}'); fila['sum']={k:len(json.dumps(su.get(k))) for k in su}; fila['odds_sum']=su.get('odds'); fila['pick']=su.get('pickcenter')
            fila['ke']=[(k.get('type',{}).get('type'),k.get('clock',{}).get('displayValue'),[p.get('athlete',{}).get('id') for p in k.get('participants') or []]) for k in su.get('keyEvents') or []]
        w(fila); print(n,l,nom,es,rel,'proveedores',pv,{v:(d['n'],len(d['tarj']),d['uu'][-1:]) for v,d in fila['props'].items()},flush=True)
    if n%2==0:
        r=g(SM+'/events/?type=football_match&state=live&limit=200'); L=r.get('events') or []; print(n,'SMARKETS en directo',len(L),r.get('_err'))
        for e in L[:60]:
            m=[x for x in g(f"{SM}/events/{e['id']}/markets/?limit=1000").get('markets') or [] if re.search('card|sent off',x.get('name',''),re.I)]
            if not m: continue
            pc=[x for x in m if x['name']=='Player to be carded']; Q=g(f"{SM}/markets/{pc[0]['id']}/quotes/") if pc else {}; C=g(f"{SM}/markets/{pc[0]['id']}/contracts/").get('contracts') if pc else []
            w(dict(q='smk',ev=e['id'],n=e['name'],full=e.get('full_slug'),mk=[(x['id'],x['name'],x.get('state'),x.get('inplay_enabled')) for x in m],quotes=Q,con=[(c['id'],c['name'],c.get('state_or_outcome')) for c in C or []])); print(n,'  smk',e['name'],[(x['name'],x.get('state'),x.get('inplay_enabled')) for x in m if 'Player' in x['name']],'con precio',sum(bool(v.get('bids') or v.get('offers')) for v in Q.values() if isinstance(v,dict)),flush=True)
n=0
while True:
    t=time.time(); vuelta(n); n+=1
    if (time.time()-T0)/60>MIN-3: break
    time.sleep(max(5,180-(time.time()-t)))
sal.close()
