"""Efecto físico del viento en contra en primavera, dentro del mismo campo y año (2015-19 y 2026 no se usaron para la regla). Se ejecuta desde esta carpeta."""
import json,gzip,numpy as np,pandas as pd,re,collections
import sys,glob; P=sys.argv[1].rstrip('/')+'/'; O={int(k):v['grados_hacia_centro'] for k,v in json.load(open('orientaciones_primavera.json')).items()}
f=P+'prim_todo.jsonl.gz' if glob.glob(P+'prim_todo.jsonl.gz') else P+'hockeybeis__primavera.jsonl.gz'; G,W=[],{}
for l in gzip.open(f,'rt'):
    r=json.loads(l)
    if r['q']=='p': G.append(r)
    else: W[(r['lat'],r['lon'],r['temp'])]=({t:i for i,t in enumerate(r['time'])},r)
R=[]
for r in G:
    w=W.get((round(r['lat'],2),round(r['lon'],2),r['temp'])) if r['lat'] else None; t=pd.Timestamp(r['hora']).round('h').strftime('%Y-%m-%dT%H:00'); s=np.nan
    if w and t in w[0] and r['sede'] in O and w[1]['wind_speed_10m'][w[0][t]] is not None: s=w[1]['wind_speed_10m'][w[0][t]]*np.cos(np.radians(w[1]['wind_direction_10m'][w[0][t]]+180-O[r['sede']]))
    v=str(r['viento']); m=re.match(r'(\d+) mph, (.*)',v); of=np.nan
    if m: of=(-1 if m[2].startswith('In From') else 1 if m[2].startswith('Out To') else 0)*int(m[1])
    R.append((r['temp'],r['sede'],s,of,(r.get('rl') or 0)+(r.get('rv') or 0)))
D=pd.DataFrame(R,columns='y sede s o c'.split()); D['e']=D.y.map(lambda y:'2015-19' if y<2020 else '2020-25' if y<2026 else '2026'); print(D.groupby('e').agg(n=('c','size'),prev=('s','count'),of=('o','count'),c=('c','mean')))
for nom,col,u in (('previsto ≥6 en contra','s',-6),('oficial ≥5 en contra','o',-5),('oficial ≥8 en contra','o',-8)):
    for e,d in D[D[col].notna()].groupby('e'):
        k=(d.sede.astype(str)+d.y.astype(str)); a=d[col]<=u; b=d[col].abs()<abs(u) 
        x=d[a|b].copy(); x['a']=a[a|b].astype(float); g=k[a|b]; x['cc']=x.c-x.groupby(g).c.transform('mean'); x['aa']=x.a-x.groupby(g).a.transform('mean'); den=(x.aa**2).sum(); 
        if den<5: print(nom,e,'pocos'); continue
        be=(x.aa*x.cc).sum()/den; se=(((x.cc-be*x.aa)**2).sum()/(len(x)-g.nunique()-1)/den)**.5; print(f'{nom:24s}{e:8s} n en contra {int(a.sum()):4d} carreras {be:+.2f} ± {se:.2f}')
