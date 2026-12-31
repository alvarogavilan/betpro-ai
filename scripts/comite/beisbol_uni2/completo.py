"""Solo descarga (ESPN): todos los partidos de una temporada, con caja (jonrones, lanzamientos por lanzador) y cuotas de ganador y hándicap (apertura/última).
Uso en Actions: completo.py <año>_<tramo 0-2>. Salida: salida/beisuni3__<arg>.jsonl.gz"""
import gzip,json,os,sys,time,urllib.request,urllib.error,datetime as dt
from concurrent.futures import ThreadPoolExecutor
Y,K=map(int,sys.argv[1].split('_')); UA={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) research-script'}; S='https://site.api.espn.com/apis/site/v2/sports/baseball/college-baseball'; C='https://sports.core.api.espn.com/v2/sports/baseball/leagues/college-baseball'
def get(u,n=4):
    for i in range(n):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=30).read())
        except urllib.error.HTTPError as e:
            if e.code in(400,404): return None
            time.sleep(15*(i+1) if e.code==429 else 2*(i+1))
        except Exception: time.sleep(2*(i+1))
def dia(d):
    o=[]
    for e in (get(f'{S}/scoreboard?dates={d:%Y%m%d}&limit=500') or {}).get('events') or []:
        c=e['competitions'][0]; s=e.get('status') or {}; eq={t['homeAway']:dict(id=t['team'].get('id'),nom=t['team'].get('displayName'),pts=t.get('score'),lin=[x.get('value') for x in t.get('linescores') or []]) for t in c['competitors']}
        o.append(dict(id=e['id'],t=e['date'],d=str(d),fin=(s.get('type') or {}).get('completed'),det=(s.get('type') or {}).get('detail'),neu=c.get('neutralSite'),not_=[n.get('headline') for n in c.get('notes') or []],sede=c.get('venue'),eq=eq,per=s.get('period')))
    return o
f=lambda x:{k:{a:(v.get('american') if isinstance(v,dict) else v) for a,v in (x.get(k) or {}).items() if a in('pointSpread','spread','moneyLine')} for k in('open','close','current')}
def caja(p):
    q=get(f"{C}/events/{p['id']}/competitions/{p['id']}/odds"); p['od']=[dict(c=x['provider']['name'],to=x.get('overUnder'),sp=x.get('spread'),h=f(x.get('homeTeamOdds') or {}),a=f(x.get('awayTeamOdds') or {}),op={k:(v or {}).get('american') for k,v in (x.get('open') or {}).items()},cl={k:(v or {}).get('american') for k,v in (x.get('close') or {}).items()}) for x in (q or {}).get('items') or []]
    if p['fin']:
        b=(get(f"{S}/summary?event={p['id']}") or {}).get('boxscore') or {}; p['bx']={}
        for t in b.get('players') or []:
            r={}
            for z in t.get('statistics') or []:
                L=z.get('labels') or z.get('names') or []
                if z.get('type')=='batting': r['bat']=dict(zip(L,z.get('totals') or []))
                if z.get('type')=='pitching': r['pit']=[[a['athlete'].get('id'),bool(a.get('starter')),*[dict(zip(L,a.get('stats') or [])).get(k) for k in('IP','PC','R','HR')]] for a in z['athletes']]
            p['bx'][t['team']['id']]=r
    return p
D=[dt.date(Y,2,13)+dt.timedelta(days=i) for i in range(135)][K*45:K*45+45]
with ThreadPoolExecutor(8) as e: P=list({p['id']:p for l in e.map(dia,D) for p in l}.values())
print(sys.argv[1],'partidos',len(P),flush=True); os.makedirs('salida',exist_ok=True)
with ThreadPoolExecutor(12) as e,gzip.open(f'salida/beisuni3__{sys.argv[1]}.jsonl.gz','wt') as g:
    for i,p in enumerate(e.map(caja,P)):
        g.write(json.dumps(p,separators=(',',':'))+'\n')
        if i%500==0: print(i,flush=True)
print('con cuota',sum(bool(p['od']) for p in P),'con caja',sum(bool(p.get('bx')) for p in P))
