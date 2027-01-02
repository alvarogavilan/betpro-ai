import json,sys,statistics as S,math,pandas as pd
sys.path.insert(0,'/home/user/betpro-ai/scripts/comite/ncaab_descanso'); import descanso as DE
def sana(k):
    x=sorted((l,(y+1-n)/2) for l,y,n in k if y and n and 0<y<1 and 0<n<1 and .97<y+n<1.10)
    return len(x)>=3 and all(b[1]<a[1] for a,b in zip(x,x[1:]))
g=pd.read_parquet('dl/hoop/mbb_2027.parquet'); g=g[g.status_type_completed==True]; T={str(i):int(h)+int(a) for i,h,a in zip(g.game_id,g.home_score,g.away_score)}
F={}
for l in open('arb/descanso.jsonl'):
    x=json.loads(l); F.setdefault(x['id'],{})[x['foto']]=x
R=[];n=0
for i,f in F.items():
    a=f.get(1)
    if not a or not a.get('kalshi'): continue
    n+=1
    if not sana(a['kalshi']): continue
    k=DE.justa(a['kalshi']); v=(a['vivo']or{}).get('total')
    if k and v and i in T: R.append((k,v,T[i],((f.get(2)or{}).get('vivo')or{}).get('total')))
print('escaleras Kalshi',n,'sanas con ESPN y final',len(R),'dif>=3',sum(abs(k-v)>=3 for k,v,*_ in R),'>=2',sum(abs(k-v)>=2 for k,v,*_ in R))
D=[r for r in R if abs(r[0]-r[1])>=3]; print('mas cerca kalshi',sum(abs(t-k)<abs(t-v) for k,v,t,_ in D),len(D),'foto2 ya corregida hacia Kalshi (a <2)',sum(1 for k,v,t,w in D if w and abs(w-k)<2),'con foto2',sum(1 for r in D if r[3]))
print('RMSE',[round(math.sqrt(S.mean((r[2]-r[j])**2 for r in R)),2) for j in(0,1)])
for p in map(json.loads,open('arb/picks_descanso.jsonl')):
    L=math.ceil(p['total']-.5)+.5-4; x=sorted((l,y) for l,y,_ in p['kalshi'])
    c=next((a[1]+(L-a[0])/(b[0]-a[0])*(b[1]-a[1]) for a,b in zip(x,x[1:]) if a[0]<=L<=b[0]),None)
    if c is None: c=x[0][1]; nota='(suelo)'
    else: nota=''
    print(p['nombre'],'línea aviso',L,'Kalshi',DE.justa(p['kalshi']),'cuota real',round(1/(c+.07*c*(1-c)),2),nota)
