import csv,sys,collections,itertools,random,math
def f(x):
    try: return float(x)
    except: return None
G=[r for r in csv.DictReader(open(sys.argv[1])) if r['roof'] in('outdoors','open') and r['location']!='Neutral' and f(r['total']) is not None and f(r['total_line']) and (f(r['wind']) or 0)>=10]
def dias(a,b):
    D=collections.OrderedDict()
    for r in sorted(G,key=lambda r:r['gameday']):
        if a<=int(r['season'])<=b:
            t,l=f(r['total']),f(r['total_line']); D.setdefault(r['gameday'],[]).append(None if t==l else t<l)
    return list(D.values())
L=lambda x,c:1.0 if x is None else (c if x else 0.0)
def ret(d,w,cs,cd):  # beneficio por 1 u por pick; w=fraccion a dobles
    n=len(d); s=sum(L(x,cs)-1 for x in d)
    if n<2: return s
    p=list(itertools.combinations(d,2)); q=n/len(p)*sum(L(a,cd)*L(b,cd)-1 for a,b in p)
    return (1-w)*s+w*q
for a,b in((2006,2015),(2016,2020),(2021,2026),(2006,2026)):
    D=dias(a,b); n=sum(map(len,D)); M=[d for d in D if len(d)>1]
    dec=[x for d in D for x in d if x is not None]
    pp=[(u,v) for d in M for u,v in itertools.combinations(d,2) if None not in(u,v)]
    print(f'\n{a}-{b}: {n} picks, {len(D)} dias ({len(M)} con 2+), acierto {sum(dec)/len(dec):.3f}; pareja acierta {sum(u and v for u,v in pp)/len(pp):.3f} vs independiente {(sum(dec)/len(dec))**2:.3f}')
    for nom,w,cs,cd in(('Sencillas Bet365 1.87',0,1.87,1),('Sencillas Betfair neta 1.95',0,1.95,1),('Dobles Bet365 1.87',1,1.87,1.87),('50/50 Betfair 1.95 + dobles',.5,1.95,1.87),('75/25',.25,1.95,1.87)):
        v=[ret(d,w,cs,cd) for d in D]; ac=pk=dd=0
        for x in v: ac+=x; pk=max(pk,ac); dd=max(dd,pk-ac)
        m=sum(v)/len(v); sd=math.sqrt(sum((x-m)**2 for x in v)/len(v))
        g=sum(math.log(max(1e-9,1+.02*x)) for x in v)
        print(f'  {nom:30s} benef {sum(v):+7.1f} u ROI {100*sum(v)/n:+5.1f}% bache {dd:5.1f} benef/desv {m/sd:.3f} banca 100 al 2%: {100*math.exp(g):.0f}')
print('\n--- sencillas completas + EXTRA en dobles (fraccion del total del dia) ---')
for a,b in((2006,2015),(2016,2026),(2006,2026)):
    D=dias(a,b)
    for cs in(1.87,1.95):
        for e in(0,.25,.5,1):
            v=[ret(d,0,cs,1)+(e*ret(d,1,cs,1.87) if len(d)>1 else 0) for d in D]; ac=pk=dd=0
            for x in v: ac+=x; pk=max(pk,ac); dd=max(dd,pk-ac)
            g=math.exp(sum(math.log(max(1e-9,1+.02*x)) for x in v))
            print(a,b,'sencilla',cs,f'extra {e:.2f}: benef {sum(v):+6.1f} u, bache {dd:4.1f}, banca 100-> {100*g:.0f}')
