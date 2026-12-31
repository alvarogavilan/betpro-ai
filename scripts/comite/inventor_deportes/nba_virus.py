"""P47: jugadores con «Illness» en el último parte oficial previo de la NBA (oct-2025 a dic-2026)."""
import gzip,json,re,collections; from equipo import *
D='/home/user/ag_datos/ola2_inventor_deportes/nba/'; U={}
eq=sorted(set(B[B.liga=='nba'].hn)); 
for i in range(4):
    for l in gzip.open(D+f'lesiones_{i}.jsonl.gz','rt'):
        r=json.loads(l); d=r['d']; h=r['h']+r['m']/60; ls=r['t'].split('\n'); te=None; fj=None; pend=False; Z=collections.Counter()
        for x in ls:
            m=re.match(r'\s*(\d\d/\d\d/\d{4})',x); 
            if m: fj=m.group(1)
            for e in eq:
                if e.replace('LA Clippers','LA Clippers') in x: te=e
            y=x.lower()
            if 'illness - illness' in y or re.search(r'illness - .*(flu|virus|gastro|stomach|respiratory)',y):
                if te and fj: Z[(fj,te)]+=1
        for t in {k for k in Z}: U.setdefault((d,)+t,{})[h]=Z[t]
        U.setdefault((d,'horas'),[]).append(h)
S={}
for k,v in U.items():
    if k[1]=='horas': continue
    d,fj,te=k
    if pd.Timestamp(fj)==pd.Timestamp(d): S[(fj,te)]=v[max(x for x in v if x<=19) if any(x<=19 for x in v) else max(v)]
S={(pd.Timestamp(a),b):n for (a,b),n in S.items()}
x=B.liga=='nba'; B['ih']=[S.get((f,n),0) if q else 0 for f,n,q in zip(B.fl,B.hn,x)]; B['ia']=[S.get((f,n),0) if q else 0 for f,n,q in zip(B.fl,B.an,x)]
print('equipos-día con enfermos',collections.Counter(S.values())); y=B[x&B.sp.notna()&(B.fl>='2025-10-21')]; m=(y.ph-y.pa+y.sp); print('margen frente a la línea del equipo con >=2 enfermos',pd.concat([m[(y.ih>=2)&(y.ia<2)],-m[(y.ia>=2)&(y.ih<2)]]).agg(['size','mean','sem']).round(2).to_dict(),'total − línea',(y.ph+y.pa-y.to)[(y.ih>=2)|(y.ia>=2)].agg(['size','mean','sem']).round(2).to_dict())
for k in(1,2,3): prueba(f'P47 NBA >={k} con enfermedad: en contra',[((B.ih>=k)&(B.ia<k),'a_sp'),((B.ia>=k)&(B.ih<k),'h_sp')]); prueba(f'P47 NBA >={k} → Menos',[((B.ih>=k)|(B.ia>=k),'menos')])
