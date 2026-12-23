"""Separa del catálogo de poly-operaciones los eventos de tenis de mesa y de esports (cat.pkl). Se ejecuta en el directorio de datos."""
import gzip, json, collections, pickle, time
H=set(int(x) for x in open('hechos.txt').read().split() if x.isdigit())
C=collections.Counter(); TT=[];ES=[]
ot=collections.Counter()
for l in gzip.open('catalogo.jsonl.gz','rt'):
    e=json.loads(l)
    s=(str(e['serie'])+' '+str(e['slug'])+' '+str(e['t'])).lower()
    tt = any(k in s for k in ('table-tennis','table tennis','setka','tt-cup','tt-elite','liga-pro','wtt','ittf','ping'))
    if tt: TT.append(e)
    elif e['dep']=='esports': ES.append(e)
    if e['partido']: C[(e['dep'],e['serie'])]+=1
pickle.dump((TT,ES,H),open('cat.pkl','wb'))
print(len(TT),len(ES))
for n,L in(('TT',TT),('ES',ES)):
    c=collections.defaultdict(lambda:[0,0,0,0,9e9,0])
    for e in L:
        r=c[e['serie']]; r[0]+=1; r[1]+=e['ev'] in H; r[2]+=len(e['m']); r[3]+=sum(m['v'] for m in e['m']); i=e['ini'] or e['fin']; r[4]=min(r[4],i); r[5]=max(r[5],i)
    print(n)
    for k,r in sorted(c.items(),key=lambda x:-x[1][0])[:45]: print(k,r[0],'hechos',r[1],'merc',r[2],'vol M',round(r[3]/1e6,2),time.strftime('%F',time.gmtime(r[4])),time.strftime('%F',time.gmtime(r[5])))
    print(collections.Counter(m['mt'] for e in L for m in e['m']).most_common(60))
print([k for k in C.most_common(200)])
