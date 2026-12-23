import csv,sys,collections,math
f=lambda x:float(x) if x not in('','NA') else None
W,C=[],[]
for r in csv.DictReader(open(sys.argv[1])):
    t,l,s=f(r['total']),f(r['total_line']),int(r['season'])
    if t is None or l is None or s<2006: continue
    w=f(r['wind']); out=r['roof'] in('outdoors','open') and r['location']!='Neutral'
    if out and w is not None and w>=10: W.append((s,r['gameday'],t-l))
    elif not out or (w is not None and w<10): C.append(t-l)
med=sorted(C)[len(C)//2]; print('mediana referencia',med,'sesgo corregido')
# mercado: P(menos L+k) = referencia centrada (50 % en la línea principal)
base=sum(d<0 for d in C)/sum(d!=0 for d in C)
def pm(k):
    p=sum(d<k for d in C)/sum(d!=k for d in C); lo=math.log(p/(1-p))-math.log(base/(1-base)); return 1/(1+math.exp(-lo))
for nom,a,b in(('2006-2020',2006,2020),('2021-2026',2021,2026),('todo',2006,2026)):
    X=[x for x in W if a<=x[0]<=b]; ns=len({x[0] for x in X}); print('==',nom,len(X))
    for k in(0,3,5,7,10):
        for marg in(1.045,1.06):
            q=1/pm(k)/marg; dia=collections.defaultdict(float); mes=collections.defaultdict(float); g=[]
            for s,d,x in X:
                v=0 if x==k else(q-1 if x<k else -1); g.append(v); dia[d]+=v; mes[d[:7]]+=v
            j=[v for v in g if v]; n=len(g); m=sum(g)/n; sd=(sum((v-m)**2 for v in g)/n)**.5
            print(f'+{k:<2} margen {marg} q {q:.2f} acierto {sum(v>0 for v in j)/len(j):.1%} ROI {m:+.1%} z {m/sd*n**.5:+.2f} días verdes {sum(v>0 for v in dia.values())/len(dia):.0%} meses {sum(v>0 for v in mes.values())/len(mes):.0%} peor mes {100*min(mes.values()):+.0f}€ temporada {100*sum(g)/ns:+.0f}€ q0 {len(j)/sum(v>0 for v in j):.2f}')
