"""Sin regla: cuánto falla el total de Kalshi en las ligas de invierno (desde el 16/12/2026). Línea = la de precio más cercano a 50 % >= 1 h antes."""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from precios import *
G=mlb([17]); G['nh'],G['na']=G.h.map(N),G.a.map(N)
for s in('LMP','LIDOM','LVBP'):
    K=kalshi([f'KX{s}GAME'],mlb([17])); I={k.split('-',1)[1]:i for k,i in zip(K.k,K.id)}; T=K.set_index('id'); E=collections.defaultdict(list)
    for f in glob.glob(D+'hockeybeis__kalshi_*.gz'):
        if 'KXLMPTOTAL' in f:
            for l in gzip.open(f,'rt'):
                r=json.loads(l)
                if r['serie']==f'KX{s}TOTAL': E[r['event_ticker'].split('-',1)[1]].append(r)
    o=[]
    for k,L in E.items():
        if k not in I: continue
        g=T.loc[I[k]]; t=g.t.timestamp(); c=[]
        for r in L:
            v=[w for w in r['velas'] or [] if t-25*3600<=w[0]<=t-3600 and w[1] is not None and w[2] is not None]
            if v and v[-1][2]-v[-1][1]<.25: c.append((abs((v[-1][1]+v[-1][2])/2-.5),r['floor_strike'],v[-1][1],v[-1][2]))
        if c: c=min(c); o.append((c[1],g.gh+g.ga,c[3],1-c[2]))
    o=pd.DataFrame(o,columns='L tot ao au'.split()); print(s,'eventos',len(E),'con línea útil',len(o),'línea',o.L.mean().round(2) if len(o) else '','real',o.tot.mean().round(2) if len(o) else '','error medio',(o.tot-o.L).abs().mean(),'margen',(o.ao+o.au-1).mean()) 
