"""Baja partidos con resultado, sede, árbitro y cuotas previas de ESPN de las ligas de censo.csv con >= MIN partidos con línea.
Uso: ligas.py <trozo> <trozos> <salida.jsonl.gz> [minutos]. Corre en Actions. La cuota se pide con el id del propio partido."""
import gzip,json,sys,time,csv,os,urllib.request,urllib.error,collections,datetime as dt
from concurrent.futures import ThreadPoolExecutor
K,N,OUT=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3]; FIN=time.time()+60*float(sys.argv[4] if len(sys.argv)>4 else 36)
UA={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) research-script'}; CO='https://sports.core.api.espn.com/v2/sports'; SI='https://site.api.espn.com/apis/site/v2/sports'
AQUI=os.path.dirname(os.path.abspath(__file__)); C=collections.Counter()
def get(u,n=4):
    global FIN
    for i in range(n):
        if time.time()>FIN: return None
        try: j=json.loads(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=30).read()); C['ok']+=1; return j
        except urllib.error.HTTPError as e:
            C[e.code]+=1
            if e.code in(400,404): return None
            if e.code in(403,429) and C[403]+C[429]>=25: print('ESPN corta: se para este trozo',flush=True); FIN=0; return None   # no se insiste
            time.sleep(30 if e.code in(403,429) else 2*(i+1))
        except Exception: C['err']+=1; time.sleep(2*(i+1))
    return None
# ya bajadas por el estudio de verano (verano__fut_*)
YA=set('arg.1 arg.2 aut.1 bol.1 bra.1 bra.2 chi.1 chn.1 col.1 concacaf.leagues.cup conmebol.libertadores conmebol.sudamericana den.1 ecu.1 irl.1 jpn.1 mex.1 mex.2 nor.1 par.1 per.1 sui.1 swe.1 uru.1 usa.1 usa.nwsl usa.open usa.usl.1 usa.usl.l1 ven.1'.split())
T=[]
for r in csv.DictReader(open(AQUI+'/censo.csv')):
    e=max(int(r['est_total']),int(r['est_ganador'])); ya=r['liga'] in('college-baseball','womens-college-basketball','mens-college-basketball','college-football','nfl','nba','wnba','ufc')
    if ya or r['liga'] in YA: continue
    if e>=200 or r['liga'] in('ufl','xfl','cfl','mens-college-hockey'):
        for y in range(max(2017,int(r['total_desde'] or r['ganador_desde'])),dt.date.today().year+1): T.append((r['deporte'],r['liga'],y,int(r['partidos'])))
T.sort(key=lambda t:(-t[3],t[1],t[2])); mias=T[K::N]; print('trozo',K,'tareas',len(mias),'de',len(T),flush=True)
def ev(e):
    c=e['competitions'][0]; st=(c.get('status') or e.get('status') or {}); 
    if not (st.get('type') or {}).get('completed'): return None
    eq={t['homeAway']:dict(id=t['team'].get('id') or t.get('id'),nom=t['team'].get('displayName'),pts=t.get('score'),lin=[x.get('value') for x in t.get('linescores') or []]) for t in c['competitors']}
    v=c.get('venue') or {}
    return dict(id=e['id'],t=e['date'],st=st['type'].get('name'),per=st.get('period'),neu=c.get('neutralSite'),tipo=(e.get('season') or {}).get('type'),fase=(e.get('season') or {}).get('slug'),v=v.get('id'),vn=v.get('fullName'),vc=(v.get('address') or {}).get('city'),asis=c.get('attendance'),eq=eq)
def lado(o):
    o=o or {}; r=dict(ml=o.get('moneyLine'),so=o.get('spreadOdds'),f=o.get('favorite'))
    for a,b in(('open','ap'),('close','ci')):
        x=o.get(a) or {}; z={k:(x.get(k) or {}).get('american') or (x.get(k) or {}).get('value') for k in('moneyLine','pointSpread','spread') if x.get(k)}
        if z: r[b]=z
    return r
def cuota(a):
    s,l,p=a; B=f"{CO}/{s}/leagues/{l}/events/{p['id']}/competitions/{p['id']}"; q=(get(B+'/odds') or {}).get('items') or []; o=[]
    for x in q:
        g=lambda b:{k:(z or {}).get('american') or (z or {}).get('alternateDisplayValue') for k,z in (x.get(b) or {}).items() if k in('over','under','total') and isinstance(z,dict)}
        o.append(dict(c=(x.get('provider') or {}).get('name'),pr=(x.get('provider') or {}).get('priority'),to=x.get('overUnder'),qo=x.get('overOdds'),qu=x.get('underOdds'),sp=x.get('spread'),em=(x.get('drawOdds') or {}).get('moneyLine'),h=lado(x.get('homeTeamOdds')),a=lado(x.get('awayTeamOdds')),ap=g('open'),ci=g('close')))
    p['od']=[x for x in o if x['to'] is not None or x['h'].get('ml') is not None]
    if p['od'] and s!='baseball':
        of=(get(B+'/officials') or {}).get('items') or []; p['arb']=[(z.get('fullName') or z.get('displayName'),(z.get('position') or {}).get('name')) for z in of]
    return p
hechas=0
with gzip.open(OUT,'wt') as f, ThreadPoolExecutor(8) as ex:
    for s,l,y,_ in mias:
        if time.time()>FIN-60: print('SIN TIEMPO',s,l,y,flush=True); continue
        paso=14 if s=='soccer' else 4; ds=[]; d=dt.date(y,1,1)
        while d.year==y: e=min(d+dt.timedelta(days=paso-1),dt.date(y,12,31)); ds.append((d,e)); d=e+dt.timedelta(days=1)
        P={}
        def tramo(x):
            a,b=x; v=(get(f'{SI}/{s}/{l}/scoreboard?dates={a:%Y%m%d}-{b:%Y%m%d}&limit=300') or {}).get('events') or []
            if len(v)>=95: v=[e for k in range((b-a).days+1) for e in (get(f'{SI}/{s}/{l}/scoreboard?dates={a+dt.timedelta(days=k):%Y%m%d}&limit=300') or {}).get('events') or []]
            return v
        for v in ex.map(tramo,ds):
            for e in v:
                try: z=ev(e)
                except Exception: C['malo']+=1; z=None
                if z: P[z['id']]=z
        R=[p for p in ex.map(cuota,[(s,l,p) for p in P.values()]) if p['od']]
        for p in R: f.write(json.dumps(dict(s=s,l=l,y=y,**p),separators=(',',':'))+'\n')
        f.flush(); hechas+=1; print(s,l,y,'partidos',len(P),'con cuota',len(R),'con árbitro',sum(bool(p.get('arb')) for p in R),flush=True)
print('hechas',hechas,'de',len(mias),dict(C))
