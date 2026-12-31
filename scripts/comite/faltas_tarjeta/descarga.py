"""ESPN (pública): relato minuto a minuto (faltas, tarjetas con motivo, goles, cambios, avisos) con alineación, estadística de jugador y árbitro. Corre en Actions; NO calcula nada.
Uso: descarga.py <liga,liga,…> <AAAA-MM-DD desde> <AAAA-MM-DD hasta> <salida.jsonl.gz>. Si ESPN responde 403 o 429 se para del todo (no se rodea) y guarda lo que lleve."""
import sys,re,calendar,gzip,json,time,threading,urllib.request,urllib.error,collections,datetime as dt
from concurrent.futures import ThreadPoolExecutor
B='https://site.api.espn.com/apis/site/v2/sports/soccer'; LG=sys.argv[1].split(','); A,Z=dt.date.fromisoformat(sys.argv[2]),dt.date.fromisoformat(sys.argv[3]); T0=time.time(); LIM=39*60; PASO=.12
lk=threading.Lock(); paso=[0.]; ERR=collections.Counter(); STOP=threading.Event()
def g(u):
    for i in range(3):
        if STOP.is_set() or time.time()-T0>LIM: return None
        with lk: t=max(time.time(),paso[0]); paso[0]=t+PASO
        time.sleep(max(0,t-time.time()))
        if STOP.is_set(): return None
        try:
            r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'betpro-biblioteca/1.0','Accept-Encoding':'gzip'}),timeout=30); b=r.read(); return json.loads(gzip.decompress(b) if b[:2]==b'\x1f\x8b' else b)
        except urllib.error.HTTPError as e:
            ERR[e.code]+=1
            if e.code in(403,429): STOP.set(); print('PARADA: ESPN responde',e.code,u,flush=True); return None
            if e.code in(400,404): return None
        except Exception as e: ERR[type(e).__name__]+=1
        time.sleep(2*(i+1))
def tramo(z):
    l,m=z; f=lambda x:(g(f'{B}/{l}/scoreboard?dates={x}&limit=500') or {}).get('events') or []
    ev=f(m)   # por mes AAAAMM: ESPN ya no admite rangos (400)
    if len(ev)>=95: ev=[e for k in range(1,1+calendar.monthrange(int(m[:4]),int(m[4:]))[1]) for e in f(f'{m}{k:02d}')]
    o=[]
    for e in ev:
        c=e['competitions'][0]; st=(e.get('status') or c.get('status') or {}).get('type') or {}
        o.append(dict(ev=e['id'],l=l,f=e['date'],y=(e.get('season') or {}).get('year'),fase=(e.get('season') or {}).get('slug'),est=st.get('name'),fin=bool(st.get('completed')),
            eq={q['homeAway']:[q['team'].get('id'),q['team'].get('displayName'),q.get('score')] for q in c['competitors']}))
    return o
NO=re.compile(r'^(Attempt|Corner|Offside|Lineups)',re.I)
def uno(p):
    if not p['fin']: return p
    s=g(f"{B}/{p['l']}/summary?event={p['ev']}")
    if s is None: return dict(p,falta=1)
    J=[]
    for q in s.get('rosters') or []:
        for z in q.get('roster') or []:
            if not(z.get('starter') or z.get('subbedIn')): continue
            st={x['name']:x.get('value') for x in z.get('stats') or []}
            J.append([z['athlete']['id'],z['athlete'].get('displayName'),q.get('homeAway'),int(bool(z.get('starter'))),(z.get('position') or {}).get('abbreviation'),int(bool(z.get('subbedOut')))]+[st.get(x) for x in('yellowCards','redCards','foulsCommitted','foulsSuffered')])
    R=[]
    for k in s.get('commentary') or []:
        t=(k.get('text') or '').strip()
        if not t or NO.match(t): continue
        c=k.get('time') or {}; y=k.get('play') or {}
        R.append([c.get('value'),c.get('displayValue'),(y.get('period') or {}).get('number'),(y.get('type') or {}).get('type'),t[:220]])
    K=[]
    for k in s.get('keyEvents') or []:
        t=(k.get('type') or {}).get('type') or ''; c=k.get('clock') or {}
        if 'card' in t or 'ubstitution' in t or k.get('scoringPlay'): K.append([t,(k.get('period') or {}).get('number'),c.get('value'),c.get('displayValue'),(k.get('team') or {}).get('id'),[(x.get('athlete') or {}).get('id') for x in k.get('participants') or []]])
    i=s.get('gameInfo') or {}
    return dict(p,j=J,k=K,r=R,nr=len(s.get('commentary') or []),arb=[(x.get('displayName'),(x.get('position') or {}).get('name')) for x in i.get('officials') or []])
T=[(l,f'{y}{m:02d}') for y in range(A.year,Z.year+1) for m in range(1,13) for l in LG if (A.year,A.month)<=(y,m)<=(Z.year,Z.month)]
with ThreadPoolExecutor(6) as ex, gzip.open(sys.argv[4],'wt') as o:
    P=list({p['ev']:p for r in ex.map(tramo,T) for p in r}.values()); print('partidos',len(P),collections.Counter((p['l'],p['f'][:4]) for p in P),round(time.time()-T0),'s',flush=True); n=m=0
    for r in ex.map(uno,sorted(P,key=lambda p:p['f'])):
        o.write(json.dumps(r,separators=(',',':'),ensure_ascii=False)+'\n'); n+=1; m+=bool(r.get('r'))
        if m in(1,400) and r.get('r'): print(json.dumps(r,ensure_ascii=False)[:6000],flush=True)
print('escritos',n,'con relato',m,dict(ERR),'PARADO' if STOP.is_set() else 'por tiempo' if time.time()-T0>LIM else 'completo',round((time.time()-T0)/60,1),'min')
