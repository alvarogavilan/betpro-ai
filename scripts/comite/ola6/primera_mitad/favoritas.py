import json,collections
d=json.load(open('/tmp/claude-0/s/121186258727/scratchpad/fc/fc.json')); L=d['ligas']; R=collections.defaultdict(lambda:collections.Counter())
for p in d['partidos']:
    if p[4] is not None and p[5] is not None: c=R[p[0]]; c['n']+=1; c['y']+=p[4]+p[5]>0; c['dos']+=p[4]+p[5]>1   # todos los que tienen marcador al descanso
    if p[8] is None or p[4] is None or p[5] is None: continue
    m=sorted(int(x.split('+')[0]) for x in p[8].split(',') if x); g1=p[4]+p[5] if p[4] is not None and p[5] is not None else sum(x<=45 for x in m)
    if len(m)!=(p[6]or 0)+(p[7]or 0): continue
    a=m[:g1]
    if a and a[-1]>52: continue
    c=R[p[0]]
    for k in(15,20,25,30):
        if not any(x<=k for x in a): c[f'n{k}']+=1; c[f'y{k}']+=g1>0
def f(c): return f"n{c['n']:6d} gol {100*c['y']/c['n']:.0f}% (cuota justa {c['n']/c['y']:.2f}) 2+ {100*c['dos']/c['n']:.0f}% | 0-0 "+' '.join(f"{k}':{100*c[f'y{k}']/max(1,c[f'n{k}']):.0f}% (≥{c[f'n{k}']/max(1,c[f'y{k}']):.2f}, n{c[f'n{k}']})" for k in(15,20,25,30) if c[f'n{k}']>=100)
T=collections.Counter(); [T.update(c) for c in R.values()]; print('TODAS'.ljust(38),f(T))
for i,c in sorted(R.items(),key=lambda z:L[z[0]]['pais']):
    if L[i]['pais'] in('Finland','New-Zealand','Iceland','Estonia','Hong-Kong','Singapore','Malaysia','Netherlands','Norway') and c['n']>100: print(f"{L[i]['pais']} {L[i]['nombre']}"[:37].ljust(38),f(c))
print('\nLiveScore (dic. 2025 a dic. 2026)'); import gzip,re
D=collections.defaultdict(list)
for l in gzip.open('dat/ls.gz','rt'): r=json.loads(l); D[r['nombre']].append(r['ht'])
for k,v in sorted(D.items()):
    if re.search('Zealand|Finland|Cambod|Hong Kong|Singapore',k) and len(v)>=25: print(k.ljust(70),f"n{len(v)} gol {100*sum(x>0 for x in v)/len(v):.0f}% 2+ {100*sum(x>1 for x in v)/len(v):.0f}%")
