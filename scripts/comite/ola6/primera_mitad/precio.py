import gzip,json,glob,pickle,bisect,numpy as np,pandas as pd,datetime as dt,re
ts=lambda s: dt.datetime.fromisoformat(s.replace('Z','+00:00')).timestamp()
W={}
for f in glob.glob('dat/dsuc__fut_*'):
    for l in gzip.open(f,'rt'):
        r=json.loads(l); ko=[k for k in r['k'] if k[3]=='Kickoff' and k[0]]
        if not ko: continue
        G=sorted([ts(k[0]) for k in r['k'] if k[0] and k[1]==1 and k[3] and re.search('Goal|Penalty - Scored',k[3]) and 'Disallow' not in k[3]])
        W[r['id']]=(r['liga'],r['espn'],ts(ko[0][0]),G)
E={}
for l in gzip.open('dat/espn_totales.jsonl.gz','rt'):
    r=json.loads(l)
    if r.get('ok'): g=[float(x[0]) for x in r['goles'] if x and x[0] is not None]; E[r['id']]=(r['liga'],sum(m<46 for m in g),len(g)==int(r['gl'])+int(r['gv']))
O=[]; PRE=[]; n=0
for f in sorted(glob.glob('dat/ops_poly_*')):
    for l in gzip.open(f,'rt'):
        e=json.loads(l); i=e['id']
        if i not in E or not E[i][2]: continue
        h=E[i][1]; fe=dt.datetime.fromtimestamp(e['inicio'],dt.timezone.utc).strftime('%Y-%m-%d')
        for m in e['mercados']:
            if m['clase'] in('ht','ft'):
                for s in 'ou':
                    q=[x for x in m['ops'] if x[1]==s and x[3]>=1 and -60<x[0]<0 and .02<x[2]<.98]
                    if q: PRE.append((i,E[i][0],fe,m['clase'],m['linea'],s,q[-1][2],h))
        if i not in W: continue
        lg,es,ko,G=W[i]
        if len(G)!=h: continue
        n+=1; d=(ko-e['inicio'])/60
        for m in e['mercados']:
            if m['clase']!='ht': continue
            L=m['linea']
            for mi in (15,20,25,30,35):
                t=d+mi+.0; g=sum(ko+60*mi>=x-0 for x in G) # goles con hora real hasta la señal
                if g+.5!=L: continue
                sg=[(y-e['inicio'])/60 for y in G if y>ko+60*mi]; sg=sg[0] if sg else 1e9   # minuto (reloj del saque previsto) del gol siguiente
                if sg<=t+1: continue                                                          # gol antes de poder apostar: no hay apuesta, para ningún lado
                for s in 'ou':
                    q=[x for x in m['ops'] if x[1]==s and x[3]>=1 and t+1<=x[0]<=t+6 and x[0]<sg-1]
                    if q: x=q[0]
                    else:
                        q=[x for x in m['ops'] if x[1]==s and x[3]>=1 and t-4<=x[0]<t+1 and x[0]<sg-1]
                        if not q: continue
                        x=q[-1]
                    O.append((i,es,lg,fe,mi,g,s,x[2],x[0]-t,False,int(h>L)))
P=pd.DataFrame(O,columns='pid espn liga f m g s p ret gol y'.split()); Q=pd.DataFrame(PRE,columns='pid liga f c L s p h'.split()); pickle.dump((P,Q),open('dat/P.pkl','wb'))
print('partidos con hora real y goles que cuadran',n,P.pid.nunique(),P.f.min(),P.f.max()); print(P.groupby(['m','g','s']).size().unstack().to_string()); print(Q.groupby(['c','L','s']).size().unstack())
