import json,gzip,glob,collections,numpy as np
ids=set(json.load(open('../ids_fuera.json'))); R={}
for p in ('/home/user/ag_datos/beis/beisuni__*.gz','/home/user/ag_datos/ola3_uni_mercados/beisuni3__*.gz'):
    for f in sorted(glob.glob(p)):
        for l in gzip.open(f,'rt'):
            x=json.loads(l)
            if x['id'] in ids: R.setdefault(x['id'],{}).update(x)
dec=lambda a:None if a in(None,'') else (lambda v:1+100/-v if v<0 else 1+v/100)(float(str(a).replace('EVEN','100')))
g=lambda t,k:(t.get(k) or {}).get('alternateDisplayValue') if isinstance(t.get(k),dict) else t.get(k)
D=[]
for i,x in R.items():
    if not x.get('fin') or not x['eq']['home'].get('pts'): continue
    for o in x['od']:
        if 'live' in o['c'].lower(): continue
        op,cl=o.get('op') or {},o.get('cl') or {}
        if g(op,'total'): break
    else: continue
    L=float(str(g(op,'total')).lstrip('ou')); C=g(cl,'total'); C=float(str(C).lstrip('ou')) if C else None; D.append((x['d'],L,dec(g(op,'under')) or 1.87,C,dec(g(cl,'under')) or 1.87,int(x['eq']['home']['pts'])+int(x['eq']['away']['pts'])))
def r(S,c=1,q=2,e=0):
    S=[s for s in S if s[c]]; u=np.array([s[q]-1 if s[5]<s[c]+e else -1 if s[5]>s[c]+e else 0 for s in S]); 
    if len(u)<5: return f'n {len(u)} suma {u.sum():.1f}'
    m=u.mean(); k=collections.defaultdict(float); [k.__setitem__(s[0],k[s[0]]+v-m) for s,v in zip(S,u)]; return f'n {len(u)} ROI {100*m:+.1f}% z {m*len(u)/sum(v*v for v in k.values())**.5:+.2f}'
F=[s for s in D if -.1448-.4397*(s[1]-12.8)<=-1]; print('terminados',len(D),'| todos Menos',r(D),'| FÓRMULA Menos',r(F),'media peor',r(F,e=-.5),'cierre',r(F,3,4)); H=[s for s in D if s[1]>=14]; print('informativo línea ≥14',r(H),'| <12',r([s for s in D if s[1]<12])); print('apertura−cierre en la fórmula',[(s[0],s[1],s[3],s[5]) for s in F])
