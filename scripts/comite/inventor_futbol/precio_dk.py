"""Paso 2 de jugador con cuota de DraftKings (ago-dic 2026) y P21. Uso: python3 -I precio_dk.py <dk.gz> <sus.gz>"""
import sys,gzip,json,re,numpy as np,pandas as pd
from collections import defaultdict,Counter
S={}; 
for l in gzip.open(sys.argv[2],'rt'): d=json.loads(l); S[d['ev']]=d
Dk=sorted((json.loads(l) for l in gzip.open(sys.argv[1],'rt')),key=lambda d:d['f'])
R=[];H=[];T=[]; pen=defaultdict(list); gol=defaultdict(int); por=defaultdict(list); ult={}; jug=defaultdict(int); prim=set()
def media(o,t): return None
for d in Dk:
    s=S.get(d['ev']); f=pd.Timestamp(d['f']); lg=d['l']; r=d.get('res') or []
    fin='FULL' in str(d.get('st')) or 'FINAL' in str(d.get('st'))
    if not fin or not r: continue
    eq={x['id']:x['lado'] for x in r}; gl={x['id']:int(x['g'] or 0) for x in r}
    # P21
    o={}
    for p in d.get('ps') or []:
        if p['k']=='1st Half Total':
            for w in('current','open'):
                q=p.get(w) or {}
                if q.get('over') and q.get('target') is not None: o.setdefault((w,q['target']),[]).append(q['over'])
    par=all(e in ult and 10<=(f-ult[e]).days<=22 for e in eq) and ((f.month in(9,10,11) and 5<=f.day<=28)); [ult.__setitem__(e,f) for e in eq]
    try: h1=sum(int(x['ls'][0]) for x in r)
    except Exception: h1=None
    for (w,t),v in o.items():
        if w=='current' and h1 is not None and '.' in str(t): H.append((par,t,v[0],h1,f))
    if s:
        L=defaultdict(list); G={}
        for x in s['j']:
            if x[4]==1: L[x[3]].append(x[0]); 
            if x[4]==1 and x[5]=='G': G[x[3]]=x[0]
        sup={}
        for e in L:
            k=por[e][-20:]; v=Counter(k).most_common(1)
            sup[e]=bool(e in G and len(k)>=6 and v[0][0]!=G[e] and v[0][1]>=.6*len(k) and v[0][0] in k[-3:])
        O={p['a']:p['current']['over'] for p in d.get('ps') or [] if p['k']=='Anytime Goalscorer' and p.get('a') and (p.get('current') or {}).get('over')}
        go={x[0]:(x[12] or 0) for x in s['j']}; li={e:Counter(pen[e][-5:]).most_common(1) for e in L}
        m=d.get('m') or {}; ou=((m.get('close') or {}).get('over') or {}).get('decimal'); tg=m.get('overUnder')
        if ou and tg==2.5: T.append((any(sup.values()),ou,sum(gl.values())>2.5,f))
        for e in L:
            ri=[c for c in L if c!=e]
            t=li[e][0] if li[e] else None; tl=t[0] if t and t[1]>=2 else None
            susp=None
            if tl and tl not in L[e]:
                c=Counter(x for x in pen[e] if x in L[e] and x!=tl); susp=c.most_common(1)[0][0] if c else None
            for a in L[e]:
                if a in O: R.append((d['ev'],f,lg,a,O[a],int(go.get(a,0)>0),bool(ri and sup.get(ri[0])),a==susp,a==tl,gol[lg,a],f.month>=8 and lg.split('.')[0] in('eng','esp','ita','ger','fra','ned','por','bel','sco','tur','gre','aut','den','sui','pol','rou','cze','aus','ksa','mex')))
        for e in G: por[e].append(G[e])
        for a,n in go.items(): gol[lg,a]+=n
    for k in d.get('ke') or []:
        if 'penalty' in k[0] and k[4]: pen[k[3]].append(k[4][0])
R=pd.DataFrame(R,columns='ev f l a o y gs sp tl gol eu'.split()); R=R[R.o.between(1.05,60)]; R['p']=np.where(R.y==1,R.o-1,-1.)
b=[1,1.7,2.2,2.8,3.5,4.5,6,8,12,20,61]; R['b']=pd.cut(R.o,b); pb=R.groupby('b',observed=True).p.mean(); R['ref']=R.b.map(pb).astype(float); hb=(R.y.groupby(R.b,observed=True).mean()); R['ey']=R.b.map(hb).astype(float)
print('titulares con cuota',len(R),R.f.min(),R.f.max()); print(R.groupby('b',observed=True).agg(n=('y','size'),marca=('y','mean'),ROI=('p','mean')).round(3).assign(necesita=lambda x:(1/(1+x.ROI)).round(2)).T.to_string())
def f(n,m):
    x=R[m]
    if len(x)<5: print(n,'n',len(x)); return
    z=(x.y-x.ey).sum()/np.sqrt((x.ey*(1-x.ey)).sum()); print(f'{n:44} n {len(x):6} marca {x.y.mean():.3f} (misma cuota {x.ey.mean():.3f}, cociente {x.y.sum()/x.ey.sum():.2f}, z {z:+.2f}) ROI {100*x.p.mean():+.1f} % z {x.p.mean()/x.p.std()*len(x)**.5:+.2f} · cuota mediana {x.o.median():.2f} · 50 €: {50*x.p.sum():+.0f} €')
f('todos',R.o>0); f('J07 contra portero suplente',R.gs); f('J07 … delanteros con cuota ≤ 4,5',R.gs&(R.o<=4.5)); f('J05 lanzador suplente, titular fuera',R.sp); f('   lanzador titular',R.tl)
f('J03 a un gol de 10, 15 o 20',R.gol.isin([9,14,19])&R.eu); f('   control 8, 13, 11',R.gol.isin([8,13,11])&R.eu); f('J03b a un gol de 5',R.gol.eq(4)&R.eu)
H=pd.DataFrame(H,columns='par t o h1 f'.split()); print('\nP21: DraftKings solo guarda el lado Más; 1.ª parte tras el parón')
for t in(.5,1.5):
    for q in(True,False): x=H[(H.t==t)&(H.par==q)]; w=(x.h1>t); print(f'  Más de {t} parón={q}: n {len(x)} sale {w.mean():.3f} implícita con margen {(1/x.o).mean():.3f} ROI Más {100*np.where(w,x.o-1,-1).mean():+.1f} %')
T=pd.DataFrame(T,columns='s o y f'.split())
for q in(True,False): x=T[T.s==q]; pr=np.where(x.y,x.o-1,-1.); print(f'P03 en DraftKings (cierre), Más 2,5, portero suplente={q}: n {len(x)} ROI {100*pr.mean():+.1f} % z {pr.mean()/pr.std()*len(x)**.5:+.2f}')
