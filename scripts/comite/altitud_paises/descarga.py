"""Solo descarga (Actions): partidos entre países de ESPN con sede, partes, minuto de cada gol y cuotas previas. Rugby: solo resultados (ESPN no guarda cuotas).
Uso: descarga.py <trozo> <trozos> <salida.jsonl.gz>. Si ESPN corta (403/429) se para; no se insiste."""
import gzip,json,sys,time,urllib.request,urllib.error,collections
from concurrent.futures import ThreadPoolExecutor
K,N,OUT=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3]; FIN=time.time()+60*36; C=collections.Counter()
UA={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) research-script'}; CO='https://sports.core.api.espn.com/v2/sports'; SI='https://site.api.espn.com/apis/site/v2/sports'
def get(u,n=4):
    global FIN
    for i in range(n):
        if time.time()>FIN: return None
        try: j=json.loads(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=30).read()); C['ok']+=1; return j
        except urllib.error.HTTPError as e:
            C[e.code]+=1
            if e.code in(400,404): return None
            if e.code in(403,429) and C[403]+C[429]>=25: print('ESPN corta: se para',flush=True); FIN=0; return None
            time.sleep(30 if e.code in(403,429) else 2*(i+1))
        except Exception: C['err']+=1; time.sleep(2*(i+1))
F=[('conmebol.libertadores',2003),('conmebol.sudamericana',2003),('fifa.worldq.conmebol',2003),('conmebol.america',2004),('conmebol.recopa',2005),('concacaf.champions',2008),('concacaf.champions_cup',2003),
   ('concacaf.leagues.cup',2019),('concacaf.central.american.cup',2023),('caf.champions',2009),('caf.confed',2009),('fifa.worldq.concacaf',2004),('concacaf.gold',2005),('concacaf.nations.league',2018),
   ('fifa.wcq.ply',2026),('fifa.worldq.caf',2006),('caf.nations_qual',2008),('caf.nations',2008),('fifa.friendly',2008),('fifa.worldq.afc',2008),('afc.cupq',2008),('afc.asian.cup',2011),('fifa.world',2006)]
R=[(x,2008) for x in('270557','242041','289234','244293','270555','268565','271937','272073','289277')]
import os
if os.environ.get('DOM')=='si': F=[(x,2021) for x in('bol.1','ecu.1','per.1','col.1','mex.1')]; R=[]   # solo minutos de los goles de las ligas con equipos de altura
T=[('soccer',l,y) for l,a in F for y in range(a,2028)]+[('rugby',l,y) for l,a in R for y in range(a,2028)]
def ev(e):
    c=e['competitions'][0]; st=c.get('status') or e.get('status') or {}; v=c.get('venue') or e.get('venue') or {}
    eq={t['homeAway']:dict(id=t['team'].get('id') or t.get('id'),nom=t['team'].get('displayName'),pts=t.get('score'),lin=[x.get('value') if x.get('value') is not None else x.get('displayValue') for x in t.get('linescores') or []]) for t in c['competitors']}
    d=[[(x.get('clock') or {}).get('value'),(x.get('clock') or {}).get('displayValue'),(x.get('team') or {}).get('id'),(x.get('type') or {}).get('text'),bool(x.get('scoringPlay')),bool(x.get('redCard')),bool(x.get('ownGoal')),bool(x.get('penaltyKick')),bool(x.get('shootout'))] for x in c.get('details') or [] if x.get('scoringPlay') or x.get('redCard')]
    return dict(id=e['id'],t=e['date'],st=(st.get('type') or {}).get('name'),fin=bool((st.get('type') or {}).get('completed')),per=st.get('period'),neu=c.get('neutralSite'),fase=(e.get('season') or {}).get('slug'),v=v.get('id'),vn=v.get('fullName'),vc=(v.get('address') or {}).get('city'),vp=(v.get('address') or {}).get('country'),eq=eq,det=d)
def lado(o):
    o=o or {}; r=dict(ml=o.get('moneyLine'),so=o.get('spreadOdds'))
    for a,b in(('open','ap'),('close','ci')):
        x=o.get(a) or {}; z={k:(x.get(k) or {}).get('american') or (x.get(k) or {}).get('value') for k in('moneyLine','pointSpread','spread') if x.get(k)}
        if z: r[b]=z
    return r
def cuota(a):
    l,p=a; o=[]
    for x in (get(f"{CO}/soccer/leagues/{l}/events/{p['id']}/competitions/{p['id']}/odds") or {}).get('items') or []:
        g=lambda b:{k:(z or {}).get('american') or (z or {}).get('alternateDisplayValue') for k,z in (x.get(b) or {}).items() if k in('over','under','total') and isinstance(z,dict)}
        o.append(dict(c=(x.get('provider') or {}).get('name'),to=x.get('overUnder'),qo=x.get('overOdds'),qu=x.get('underOdds'),sp=x.get('spread'),em=(x.get('drawOdds') or {}).get('moneyLine'),h=lado(x.get('homeTeamOdds')),a=lado(x.get('awayTeamOdds')),ap=g('open'),ci=g('close')))
    p['od']=o; return p
mias=T[K::N]; print('tareas',len(mias),'de',len(T),flush=True)
with gzip.open(OUT,'wt') as f, ThreadPoolExecutor(8) as ex:
    for s,l,y in mias:
        if time.time()>FIN-60: print('SIN TIEMPO',l,y,flush=True); continue
        P={}
        for v in ex.map(lambda m:(get(f'{SI}/{s}/{l}/scoreboard?dates={y}{m:02d}&limit=900') or {}).get('events') or [],range(1,13)):
            for e in v:
                try: z=ev(e); P[z['id']]=z
                except Exception: C['malo']+=1
        if s=='soccer' and y>=2019 and R: L=list(ex.map(cuota,[(l,p) for p in P.values()]))
        else: L=list(P.values())
        for p in L: f.write(json.dumps(dict(s=s,l=l,y=y,**p),separators=(',',':'),ensure_ascii=False)+'\n')
        f.flush(); print(s,l,y,'partidos',len(P),'con cuota',sum(bool(p.get('od')) for p in L),'con sede',sum(bool(p['vc']) for p in L),'con goles',sum(bool(p['det']) for p in L),flush=True)
print(dict(C))
