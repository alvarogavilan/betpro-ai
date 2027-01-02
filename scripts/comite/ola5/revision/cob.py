import json,pandas as pd,datetime as D,collections as c
V={}
for l in open('arb/vistos.jsonl'):
    v=json.loads(l); V[v['id']]=v
g=pd.read_parquet('dl/hoop/mbb_2027.parquet'); g=g[g.status_type_completed==True]
g['t']=pd.to_datetime(g.date,utc=True); x=g[(g.t>='2026-12-15 16:00')&(g.t<'2027-01-01 12:00')]
K=c.defaultdict(c.Counter); M=[]; lat=[]
for _,r in x.iterrows():
    v=V.get(str(r.game_id)); d=str((r.t-pd.Timedelta(hours=6)).date())
    if v is None: K[d]['no visto']+=1; M.append((str(r.t)[5:16],r.home_display_name,r.away_display_name))
    else:
        K[d][v['estado']]+=1
        if v['estado']=='a tiempo' and d>='2026-12-27': lat.append(((v['t']-r.t.timestamp())/60,v['min']))
for d in sorted(K): print(d,dict(K[d]))
print(len(M)); [print(m) for m in M if m[0]>='12-24']
mi=sorted(l[1] for l in lat); n=len(mi); print('min de juego al ver el trío (desde 27/12)',n,[mi[int(n*p)] for p in(.1,.5,.75,.9)])
import json as j
P=[json.loads(l) for l in open('arb/picks_af.jsonl')]
R={r['id']:r for r in json.load(open('sal/todo.json'))}
for p in P:
    r=R.get(f"ncaab-{p['id']}-menos"); 
    print(p['nombre'][:45],'min',p['min'],'mk',(p.get('linea_pre')or{}).get('total'),(p.get('linea_vivo')or{}).get('total'),'aviso +s',round(D.datetime.fromisoformat(r['enviado'].replace('Z','+00:00')).timestamp()-p['t']) if r else 'SIN AVISO', r and r['resolver']['linea'], round(p['pred'],2))
