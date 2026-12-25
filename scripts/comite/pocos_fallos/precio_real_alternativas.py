"""¿Se pagan de verdad las líneas alternativas del Menos? Precio real de Smarkets (a favor, sin comisión y con el 2 %), partidos NFL. Uso: precio_real_alternativas.py <dir fotos .jsonl.gz>"""
import sys,glob,gzip,json,re,statistics as st
ult={}
def limpia(L):   # la cuota del Menos tiene que bajar al subir la línea: fuera las que rompen el orden con la mayoría
    k=sorted(L); mid={x:2/(1/L[x][0]+1/L[x][1]) for x in k}
    return {x:L[x] for x in k if sum((mid[y]<mid[x])!=(y>x) for y in k if y!=x and abs(y-x)>=1)<=.3*len(k)}
for f in sorted(glob.glob(sys.argv[1]+'/*.jsonl.gz')):
    for l in gzip.open(f,'rt'):
        if 'american_football' not in l or '/nfl/' not in l.lower(): continue
        r=json.loads(l); L={}
        for m in r['merc']:
            z=re.fullmatch(r'over/under (\d+(?:\.\d+)?)(?: points)?',m['n'].strip().lower())   # solo el total del partido
            if not z or float(z.group(1))<30: continue
            for c in m['c']:
                if 'under' in c['n'].lower() and c.get('back') and c.get('lay'): L[float(z.group(1))]=(c['back'],c['lay'],c.get('vb'))
        if len(L)>=2 and r.get('faltan',0)>=-1: ult[r['ev']]=(r['nombre'],r['inicio'],r['faltan'],limpia(L))
print('partidos NFL con varias líneas:',len(ult)); D={k:[] for k in(3,5,7,10)}
for n,i,fa,L in ult.values():
    p=min(L,key=lambda k:abs(2/(1/L[k][0]+1/L[k][1])-2)) if L else None
    if p is None or abs(2/(1/L[p][0]+1/L[p][1])-2)>.12: continue
    for d in D:
        for e in(0,.5,-.5):
            if p+d+e in L and not e: D[d].append((L[p+d][0],L[p+d][1],n,p)); break
MIN={3:1.60,5:1.48,7:1.38,10:1.28}
for d,v in D.items():
    if not v: print(d,'sin datos'); continue
    c=sorted(x[0] for x in v); net=[1+(x-1)*.98 for x in c]
    print(f'+{d}: n {len(c)} mediana {st.median(c):.2f} (neta {st.median(net):.2f}) de {c[0]:.2f} a {c[-1]:.2f} · llega al mínimo {MIN[d]:.2f}: {sum(x>=MIN[d] for x in net)}/{len(c)} · cuota justa (centro) {st.median([2/(1/x[0]+1/x[1]) for x in v]):.2f}')
for n,i,fa,L in list(ult.values())[-3:]: print(i,n,fa,{k:L[k] for k in sorted(L)})
B={n:{d:x[0] for d in D for x in D[d] if x[2]==n} for n in {x[2] for v in D.values() for x in v}}; ok=lambda q,d:q.get(d,0)>=MIN[d]
print(f"escalera (precio sin comisión): partidos {len(B)} · paga +5 a 1,48: {sum(ok(q,5) for q in B.values())} de {sum(5 in q for q in B.values())} · +5 o +3: {sum(ok(q,5) or ok(q,3) for q in B.values())}")
