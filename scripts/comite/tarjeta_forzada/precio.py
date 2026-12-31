"""Paso 2: precio real de DraftKings (ago-dic 2026). Uso: precio.py <dk.gz> <sus.gz>"""
import sys,gzip,json,numpy as np,pandas as pd
from collections import defaultdict
UM={**{l:5 for l in 'esp.1 esp.2 eng.1 eng.2 eng.3 eng.4 eng.5 ita.1 ita.2 ger.1 ger.2 por.1 bel.1'.split()}}; S=[json.loads(l) for l in gzip.open(sys.argv[2],'rt')]; S=sorted(S,key=lambda d:d['f']); DK={}
for l in gzip.open(sys.argv[1],'rt'):
    d=json.loads(l); o={}
    for p in d.get('ps') or []:
        if p['k']=='To Receive a Card' and p.get('a') and (p.get('current') or {}).get('over'): o[p['a']]=float(p['current']['over'])
    if o: DK[d['ev']]=o
ac=defaultdict(int); el=defaultdict(lambda:1500.); R=[]; cal=defaultdict(list)
for d in S:
    j=d['j']; eq={x[2]:x[3] for x in j}; a,b=eq.get('home'),eq.get('away')
    if not a or not b: continue
    ga=sum((x[8+4] or 0) for x in j if x[3]==a)+0; gb=sum((x[8+4] or 0) for x in j if x[3]==b); 
    for x in j:
        riv=b if x[3]==a else a; y=int(bool(x[14] or 0)); r=int(bool(x[15] or 0)); o=DK.get(d['ev'],{}).get(x[0])
        if o and x[4]==1: R.append((d['ev'],d['l'],d['f'],x[3],riv,x[0],x[5],o,int(y or r),ac[d['l'],x[0]],el[d['l'],x[3]],el[d['l'],riv]))
        ac[d['l'],x[0]]+=y and not r
    s=1 if ga>gb else .5 if ga==gb else 0; k=30*(s-1/(1+10**(-(el[d['l'],a]+65-el[d['l'],b])/400))); el[d['l'],a]+=k; el[d['l'],b]-=k; cal[d['l'],a].append((d['f'],b)); cal[d['l'],b].append((d['f'],a))
R=pd.DataFrame(R,columns='ev l f c riv a pos o y ac ec er'.split()); R=R[R.o.between(1.05,60)]; R['u']=np.where(R.y==1,R.o-1,-1.)
def tx(x): return f'n {len(x):5d} sale {x.y.mean()*100:4.1f}% cuota media {x.o.mean():5.2f} ROI {x.u.mean()*100:+5.1f}% → hace falta ×{x.y.mean() and 1/(1+x.u.mean()):.2f}' if len(x)>9 else f'n {len(x)}'
print('cuotas de titulares',len(R),'partidos',R.ev.nunique(),tx(R))
for lo,hi in((1,2.5),(2.5,3.5),(3.5,4.5),(4.5,6),(6,9),(9,60)): print(f'  cuota {lo}-{hi}',tx(R[(R.o>=lo)&(R.o<hi)]))
E=R[R.l.isin(UM)&R.ac.le(8)]; print('\nligas de 5 amarillas'); [print('  lleva',i,tx(E[E.ac==i])) for i in range(0,7)]
R.to_pickle(sys.argv[2]+'.tar.pkl')
sig={(l,c):{v[i][0]:(v[i+1][1] if i+1<len(v) else None,v[i+2][1] if i+2<len(v) else None) for i in range(len(v))} for (l,c),v in cal.items()}; fin={k:v for k,v in el.items()}; rk={}
for l in UM: t=sorted([(v,c) for (q,c),v in fin.items() if q==l],reverse=True); rk[l]={c:i/len(t) for i,(v,c) in enumerate(t)}
n=[sig[l,c].get(f,(None,None)) for l,c,f in zip(E.l,E.c,E.f)]; E=E.assign(n1=[rk[l].get(a,np.nan) for l,(a,b) in zip(E.l,n)],n2=[rk[l].get(b,np.nan) for l,(a,b) in zip(E.l,n)],me=[rk[l].get(c,np.nan) for l,c in zip(E.l,E.c)])
g=E[(E.ac==4)]; print('\ncon 4 · equipo grande (20 %)',tx(g[g.me<.2]),'| siguiente fácil',tx(g[(g.me<.2)&(g.n1>=.5)]),'| y después grande',tx(g[(g.me<.2)&(g.n1>=.5)&(g.n2<.25)])); print('cualquier equipo, siguiente fácil y después grande',tx(g[(g.n1>=.5)&(g.n2<.25)]))
