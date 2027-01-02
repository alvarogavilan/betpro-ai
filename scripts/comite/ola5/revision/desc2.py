import json,sys,statistics as S,pandas as pd,math
sys.path.insert(0,'/home/user/betpro-ai/scripts/comite/ncaab_descanso'); import descanso as DE
g=pd.read_parquet('dl/hoop/mbb_2027.parquet'); g=g[g.status_type_completed==True]; T={str(i):int(h)+int(a) for i,h,a in zip(g.game_id,g.home_score,g.away_score)}
print('acabados',len(T))
F={}
for l in open('arb/descanso.jsonl'):
    x=json.loads(l); F.setdefault(x['id'],{})[x['foto']]=x
R=[]
for i,f in F.items():
    a=f.get(1); 
    if not a or i not in T: continue
    k=DE.justa(a.get('kalshi') or []); v=(a['vivo']or{}).get('total'); v2=((f.get(2)or{}).get('vivo')or{}).get('total')
    if k and v: R.append((a['nombre'],T[i],v,k,v2,a['ph']+a['pa'],a['pre'].get('total')))
n=len(R); print(n,'RMSE espn1',math.sqrt(S.mean((t-v)**2 for _,t,v,*_ in R)),'kalshi',math.sqrt(S.mean((r[1]-r[3])**2 for r in R)))
R2=[r for r in R if r[4]]; print(len(R2),'espn2',math.sqrt(S.mean((r[1]-r[4])**2 for r in R2)),'kal',math.sqrt(S.mean((r[1]-r[3])**2 for r in R2)))
D=[r for r in R if abs(r[2]-r[3])>=3]; print('dif>=3:',len(D),'mas cerca Kalshi',sum(abs(r[1]-r[3])<abs(r[1]-r[2]) for r in D))
for s in(1,-1):
    x=[r for r in D if (r[3]-r[2])*s>0]; print('kalshi','>' if s>0 else '<','espn',len(x),'final-espn',S.mean(r[1]-r[2] for r in x),'final-kalshi',S.mean(r[1]-r[3] for r in x), 'overs espn',sum(r[1]>r[2] for r in x))
