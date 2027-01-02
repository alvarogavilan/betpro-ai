import json,sys,statistics as S
sys.path.insert(0,'/home/user/betpro-ai/scripts/comite/ncaab_descanso'); import descanso as DE
from desc3h import sana
Q={4:[],2:[],0:[]}
for l in open('arb/descanso.jsonl'):
    a=json.loads(l)
    if a['foto']!=1 or not sana(a.get('kalshi') or []): continue
    k=DE.justa(a['kalshi'])
    if not k: continue
    x=sorted((l_,y) for l_,y,_ in a['kalshi'])
    for d in Q:
        L=k-d; c=next((p[1]+(L-p[0])/(q[0]-p[0])*(q[1]-p[1]) for p,q in zip(x,x[1:]) if p[0]<=L<=q[0]),None)
        if c: Q[d].append(1/(c+.07*c*(1-c)))
for d,m in((4,1.49),(2,1.63),(0,1.86)): v=sorted(Q[d]); print('línea −',d,'n',len(v),'cuota neta mediana',round(S.median(v),2),'llega a',m,f'{100*sum(z>=m for z in v)/len(v):.0f}%')
P=[json.loads(l) for l in open('reg/../arb/picks_af.jsonl')]
