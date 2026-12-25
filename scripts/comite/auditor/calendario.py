"""Calendario simulado con la regla del viento CONFIRMADO (previsiones de −2 y −1 días ≥ 10 mph), 26/12/2026.
Cambia la «v» de sim-data (antes usaba el viento medido, que al apostar no se conoce). Uso: python3 calendario.py <dir nvp> <app.html>"""
import sys,json,gzip,re,csv
d,app=sys.argv[1:3]; G={r['game_id']:r for r in csv.DictReader(open(d+'/games.csv'))}; V={}; n=0; ya=set()
for l in gzip.open(d+'/runs.jsonl.gz','rt'):
    r=json.loads(l); g=G.get(r['game_id']); h=r.get('h') or {}; a,b=[(h.get(f'wind_speed_10m_previous_day{k}') or [None])[0] for k in(2,1)]
    if not g or g['gameday']<'2025-09-01' or not g['total'] or not g['total_line'] or g['roof'] not in('outdoors','open') or g['location']!='Home': continue
    ya.add(g['gameday'])
    if a is None or b is None or a<10 or b<10: continue
    t,L=float(g['total']),float(g['total_line']); u=0 if t==L else .87 if t<L else -1; s=0 if t==L+5 else .48 if t<L+5 else -1
    x=V.setdefault(g['gameday'],[0,0,0,0,0]); x[0]+=100*u; x[1]+=u>0; x[2]+=1; x[3]+=100*s; x[4]+=s>0; n+=1
H=open(app).read(); m=re.search(r'<script id="sim-data" type="application/json">(.*?)</script>',H); D=json.loads(m[1]); fin=max(ya)
for k in list(D):
    if k<=fin: D[k].pop('v',None)   # después del último día con previsiones se deja lo avisado de verdad
for k,x in V.items(): D.setdefault(k,{})['v']=[round(x[0]),int(x[1]),x[2],round(x[3]),int(x[4])]
D={k:D[k] for k in sorted(D) if D[k]}
open(app,'w').write(H[:m.start(1)]+json.dumps(D,separators=(',',':'))+H[m.end(1):])
import collections; w=dict(v=1,a=.5,p=.5); M=collections.defaultdict(float); dias=[]
for i,nom in((0,'normal'),(3,'segura')):
    M.clear(); dias=[]; 
    for k,x in D.items(): e=sum(x[t][i]*w[t] for t in x); M[k[:7]]+=e; dias.append(e)
    print(nom,f'viento n {n} · total {sum(dias):+.0f} · desde sep 26 {sum(v for k,v in M.items() if k>="2026-09"):+.0f} · días verdes {100*sum(e>0 for e in dias)/len(dias):.0f}% de {len(dias)} · meses',{k:round(v) for k,v in M.items()}, '· solo viento',round(sum(x["v"][i] for x in D.values() if "v" in x)), 'aciertos',sum(x['v'][1 if i==0 else 4] for x in D.values() if 'v' in x),'de',sum(x['v'][2] for x in D.values() if 'v' in x))
