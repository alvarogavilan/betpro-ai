import gzip,json,glob,collections,numpy as np
A=collections.defaultdict(lambda: collections.Counter()); P=collections.defaultdict(list); imp=collections.defaultdict(list); pr=collections.defaultdict(list); vis=set()
for f in sorted(glob.glob('/home/user/ag_datos/mapa/us/nbaest__espn_nba_*.jsonl.gz')):
    for l in gzip.open(f,'rt'):
        r=json.loads(l)
        if r['tipo'] not in (2,3) or r['id'] in vis: continue
        vis.add(r['id']); e=r['eq']
        try: h=[int(float(x)) for x in e['home']['lin']]; a=[int(float(x)) for x in e['away']['lin']]
        except Exception: continue
        if len(h)<4 or len(a)<4 or sum(h)+sum(a)<120: continue
        q=[x+y for x,y in zip(h[:4],a[:4])]; m=max(q); k=[i for i in range(4) if q[i]==m]; t=r['temp']; A[t]['empate' if len(k)>1 else k[0]+1]+=1; P[t].append(q); imp[t].append((sum(h)+sum(a))%2); pr[t].append(len(h)>4)
for t in sorted(A):
    n=sum(A[t].values()); print(t,n,' '.join(f'{k}º {100*A[t][k]/n:4.1f}%' if k!='empate' else f'emp {100*A[t][k]/n:4.1f}%' for k in (1,2,3,4,'empate')),'puntos',np.mean(P[t],0).round(1),f'impar {100*np.mean(imp[t]):.1f}% prórroga {100*np.mean(pr[t]):.1f}%')
