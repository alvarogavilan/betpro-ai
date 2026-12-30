"""python3 -W ignore estudio.py <dir beisuni>   Ver PROTOCOLO.md"""
import sys,os,collections,numpy as np,pandas as pd
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','beisbol_uni2')); import base as BB
U=BB.tabla(sys.argv[1],a3=True); inf=BB.inf; E=U.f==1; med=U.to[E].median(); fav=np.maximum(U.phome,1-U.phome)
H=collections.defaultdict(list); c=pd.Series(np.nan,index=U.index)
for d,g in U.groupby('dl',sort=True):
    for i in g.index:
        a,b=H[(U.hid[i],U.y[i])],H[(U.aid[i],U.y[i])]
        if len(a)>=10 and len(b)>=10: c[i]=(np.mean(a)+np.mean(b))/2
    for i in g.index:
        if U.per[i] and U.per[i]==U.per[i]:
            for k in (U.hid[i],U.aid[i]): H[(k,U.y[i])].append(U.per[i]<9)
orden=U.sort_values('t').groupby(['par','dl']).cumcount()
print('n por fase',U.f.value_counts().sort_index().to_dict(),'mediana total',med,'| cortos',(U.per<9).groupby(U.y).mean().round(3).to_dict(),'| con ganador',U.phome.notna().groupby(U.f).sum().to_dict())
V=[]
for p in (.65,.70,.75,.80,.85): V.append((f'local ≥{p:.2f} → Menos',U.phome>=p,'uM'))
for p in (.35,.30,.25): V.append((f'local ≤{p:.2f} → Más',U.phome<=p,'uO'))
for p in (.75,.80,.85):
    for l,s in (('uM','Menos'),('uO','Más')): V.append((f'favorito ≥{p:.2f} y total ≥{med} → {s}',(fav>=p)&(U.to>=med),l))
for q in (.8,.9):
    k=c[E].quantile(q)
    for l,s in (('uM','Menos'),('uO','Más')): V.append((f'cortos previos ≥{k:.3f} (p{int(q*100)}) → {s}',c>=k,l))
for o,nom in ((1,'2.º del día'),(0,'1.º del día')):
    for l,s in (('uM','Menos'),('uO','Más')): V.append((f'{nom} → {s}',U.doble&(orden==o),l))
print('variantes',len(V)); N=0
for n,m,l in V:
    e,g=U[l][m&E].dropna(),U[l][m&(U.f==2)].dropna(); j=pd.concat([e,g]); z=j.mean()/(j.std()/len(j)**.5) if len(j)>9 else 0
    ok=len(e)>=40 and len(g)>=40 and e.mean()>0 and g.mean()>0 and z>=2.5; N+=ok
    print('PASA' if ok else '    ',f'{n:46s}',inf(e),'|',inf(g),f'| z conj {z:+.2f}')
    if ok: print('      CIEGO 2026:',inf(U[l][m&(U.f==3)]))
print('pasan a CIEGO',N,'de',len(V))
print('\ndescriptivo (2023-25): carreras − línea por probabilidad del local')
x=U[(U.f<3)&U.phome.notna()]; print((x.pts-x.to).groupby(pd.cut(x.phome,[0,.25,.35,.5,.65,.75,.85,1])).agg(['size','mean','sem']).round(2).to_string())
