import json,gzip,re,collections,datetime,zoneinfo,numpy as np
K='/home/user/ag_datos/ola5/ebasket/kal/'; NY=zoneinfo.ZoneInfo('America/New_York'); ME={m:i+1 for i,m in enumerate('JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split())}
def ini(e): m=re.match(r'KXESOCCERGAME-(\d\d)([A-Z]{3})(\d\d)(\d\d)(\d\d)',e); return datetime.datetime(2000+int(m[1]),ME[m[2]],int(m[3]),int(m[4]),int(m[5]),tzinfo=NY).timestamp()
H={}; 
for l in gzip.open(K+'hitos_KXESOCCERGAME.jsonl.gz','rt'):
    h=json.loads(l); f=datetime.datetime.fromisoformat(h['fin'].replace('Z','+00:00')).timestamp() if h.get('fin') else None; H[h['ev']]=(f-ini(h['ev']))/60 if f else None
x=np.array([v for v in H.values() if v is not None]); print('sin fin',sum(v is None for v in H.values()),'acaba antes de 9 min %.4f'%(x<9).mean(),'después de 18 min %.4f'%(x>18).mean())
n=esc=mid=0; mx=[]; hz=collections.defaultdict(list); S=collections.defaultdict(lambda:[0,0]); vo=collections.Counter(); tv=collections.Counter()
for l in gzip.open(K+'velas_KXESOCCERGAME.jsonl.gz','rt'):
    t,v=json.loads(l); n+=1
    if not v: continue
    m=max((c[2] or 0) for c in v); f=1
    if m<=.0101: f=100; esc+=1
    elif m<.03: mid+=1
    e=t.rsplit('-',1)[0]; t0=ini(e); k=0 if t.endswith('TIE') else 1
    for c in v:
        a=(c[0]-t0)/60
        if -12<=a<=14 and c[1] is not None and c[2] is not None: b=int(a//2*2); hz[b,k].append((c[2]-c[1])*f); vo[b]+=c[6]>0; tv[b]+=1
    u=[c for c in v if (c[0]-t0)/60<=-6]
    if u: S[e][0]+=(u[-1][1]+u[-1][2])*f/2; S[e][1]+=1
print('mercados',n,'escala corregida',esc,'dudosos',mid); s=np.array([a for a,k in S.values() if k==3]); print('suma de los tres precios medios 6 min antes',np.percentile(s,(1,10,50,90,99)).round(3),len(s))
for b in sorted(tv): print(b,'horquilla mediana equipos %.3f empate %.3f'%(np.median(hz[b,1]),np.median(hz[b,0]) if hz[b,0] else 0),'con volumen %.2f'%(vo[b]/tv[b]))
