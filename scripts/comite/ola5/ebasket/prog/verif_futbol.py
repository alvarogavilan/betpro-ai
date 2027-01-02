# Réplica independiente del descanso (fútbol esport, Kalshi). Solo hasta el 11/12: el tramo ciego no se toca.
import gzip,json,numpy as np,datetime as D,collections,re
iso=lambda s:D.datetime.fromisoformat(s.replace('Z','+00:00')).timestamp()
K='kal/'; H={}; FIN=iso('2026-12-12T00:00:00Z')
for l in gzip.open(K+'hitos_KXESOCCERGAME.jsonl.gz','rt'):
    h=json.loads(l); v=h.get('vivo') or {}; i=iso(h['ini'])
    try: p=(v['home_periods']['period_1'],v['away_periods']['period_1'],v['home_score'],v['away_score'])
    except Exception: continue
    if i<FIN and '(' in h['tit']: H[h['ev']]=(i,p,*[re.search(r'\((.*?)\)',x).group(1).upper() for x in (h['det']['home_team_name'],h['det']['away_team_name'])])
R={}
for l in gzip.open(K+'mercados_KXESOCCERGAME.jsonl.gz','rt'):
    m=json.loads(l)
    if m['event_ticker'] in H: R[m['ticker']]=(m['result']=='yes',m['yes_sub_title'],m.get('_h'))
T=collections.defaultdict(list); usados=collections.Counter()
for l in gzip.open(K+'velas_KXESOCCERGAME.jsonl.gz','rt'):
    t,v=json.loads(l); e=t.rsplit('-',1)[0]
    if e not in H or t not in R: continue
    i,(h,a,fh,fa),jh,ja=H[e]; g,tit,hist=R[t]; x=[w for w in v if 5.5<(w[0]-i)/60<=6.5 and w[2]]
    if not x: continue
    c=x[-1][2]*(100 if hist else 1)
    if not .02<c<.98 or (x[-1][5] or 0)<=0 and not x[-1][-1]: continue
    z=re.search(r'\((.*?)\)',tit); q='E' if not z else 'H' if z.group(1).upper()==jh else 'A'
    l='H' if h>a else 'A' if a>h else 'E'; d=abs(h-a); r=(g,c+.07*c*(1-c),int(i//86400))
    if d==0: T[f'{min(h,2)}-{min(h,2)} → '+('empate' if q=='E' else 'un jugador')].append(r)
    else: T[f'por {min(d,3)} → '+('empate' if q=='E' else 'el que gana' if q==l else 'el que pierde')].append(r)
for k in sorted(T):
    A=np.array(T[k],float); G=A[:,0]-A[:,1]; roi=G.sum()/A[:,1].sum(); u,j=np.unique(A[:,2],return_inverse=True); s=np.bincount(j,G-roi*A[:,1])
    print(f'{k:28s} n {len(A):5d} acierta {100*A[:,0].mean():5.1f} % cuota {1/A[:,1].mean():5.2f} ganancia {100*roi:+6.1f} % z {roi*A[:,1].sum()/np.sqrt((s**2).sum()):+.2f}')
