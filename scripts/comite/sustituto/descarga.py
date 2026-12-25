"""ESPN: por partido, titulares y suplentes con sus tiros, faltas y goles, y quién sale por quién. Uso: descarga.py <espn_dk.jsonl.gz> <salida.jsonl.gz>"""
import sys,gzip,json,time,threading,urllib.request,concurrent.futures as cf
S='https://site.api.espn.com/apis/site/v2/sports/soccer'; lk=threading.Lock(); paso=[0.]; T0=time.time()
def g(u):
    for i in range(4):
        with lk: t=max(time.time(),paso[0]); paso[0]=t+.09
        time.sleep(max(0,t-time.time()))
        try:
            r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'betpro-biblioteca/1.0','Accept-Encoding':'gzip'}),timeout=30); b=r.read(); return json.loads(gzip.decompress(b) if b[:2]==b'\x1f\x8b' else b)
        except Exception as e:
            if getattr(e,'code',0) in (403,404): return {}
            time.sleep(2*(i+1))
    return {}
Q=['totalShots','shotsOnTarget','foulsCommitted','foulsSuffered','totalGoals','goalAssists','yellowCards','redCards','ownGoals','offsides','saves']
def uno(e):
    if time.time()-T0>3000: return None
    l,i,f=e; s=g(f'{S}/{l}/summary?event={i}'); J=[]
    for q in s.get('rosters') or []:
        for z in q.get('roster') or []:
            st={x['name']:x.get('value') for x in z.get('stats') or []}
            if z.get('starter') or z.get('subbedIn'): J.append([z['athlete']['id'],z['athlete'].get('displayName'),q.get('homeAway'),(q.get('team') or {}).get('id'),int(bool(z.get('starter'))),(z.get('position') or {}).get('abbreviation'),int(bool(z.get('subbedOut'))),(z.get('subbedInFor') or {}).get('athlete',{}).get('id') or (z.get('subbedInFor') or {}).get('jersey')]+[st.get(x) for x in Q])
    C=[[k.get('clock',{}).get('displayValue'),(k.get('team') or {}).get('id'),[p.get('athlete',{}).get('id') for p in k.get('participants') or []],str(k.get('text'))[:160]] for k in s.get('keyEvents') or [] if 'ubstitution' in str(k.get('type',{}).get('type'))]
    G=[[k.get('clock',{}).get('displayValue'),k.get('type',{}).get('type'),[p.get('athlete',{}).get('id') for p in k.get('participants') or []]] for k in s.get('keyEvents') or [] if k.get('scoringPlay')]
    return dict(ev=i,l=l,f=f,j=J,c=C,g=G)
ev=[(d['l'],d['ev'],d['f']) for d in map(json.loads,gzip.open(sys.argv[1],'rt'))]; ev=[e for e in ev if e[0]!='fifa.friendly']; n=0
with gzip.open(sys.argv[2],'wt') as o, cf.ThreadPoolExecutor(8) as ex:
    for r in ex.map(uno,ev):
        if r and r['j']:
            o.write(json.dumps(r,separators=(',',':'),ensure_ascii=False)+'\n'); n+=1
            if n<=2: print(json.dumps(r,ensure_ascii=False)[:1800])
print('partidos',len(ev),'con alineación',n,round((time.time()-T0)/60,1),'min')
