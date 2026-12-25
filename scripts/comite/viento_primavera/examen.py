import json,sys,statistics as st
D=json.load(open(sys.argv[1])); O=1.87; X=[]
for e in D:
    t=[c[1] for c in e['cu'] if c[1] and 20<c[1]<70]; w=e.get('prev') if e.get('prev') is not None else e.get('era')
    if not t or w is None: continue
    ap=[c[3] for c in e['cu'] if c[3] and 20<c[3]<70]; X.append((e['l'],e['f'],st.median(t),st.median(ap) if ap else None,w,e['pts'],e.get('era')))
def r(q,li=2):
    g=[0 if x[5]==x[li] else O-1 if x[5]<x[li] else -1 for x in q if x[li]]; n=len(g)
    if n<5: return f'n {n}'
    m=st.mean(g); return f'{100*m:+.1f}% (n {n}, gana {sum(a>0 for a in g)}, z {m/(st.pstdev(g)/n**.5):.2f})'
W=[x for x in X if x[4]>=10]; C=[x for x in X if x[4]<10]; print('PRINCIPAL ≥10 mph:',r(W),'| control <10:',r(C))
for n,f in (('pretemporada NFL',lambda x:x[0]=='nfl'),('primavera',lambda x:x[0]!='nfl')): print(' ',n,'≥10',r([x for x in W if f(x)]),'| <10',r([x for x in C if f(x)]),'| años',sorted({x[1][:4] for x in X if f(x)}))
for u in(8,12,15): print('  secundario ≥',u,r([x for x in X if x[4]>=u]))
print('  secundario apertura ≥10',r(W,3),'| <10',r(C,3)); print('  secundario solo ERA5 ≥10',r([x for x in X if x[6] is not None and x[6]>=10]))
for a,b in((0,5),(5,10),(10,15),(15,40)): q=[x for x in X if a<=x[4]<b]; print('  puntos menos línea, viento',a,b,round(st.mean(x[5]-x[2] for x in q),2) if q else '',len(q))
