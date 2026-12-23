# solo ENTRENO+ELEGIR (< 2026-10-01). ¿V1 es informacion o desfase de hora / cierre rancio / partido empezado?
import sys,re,pickle,unicodedata
sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__)))
import numpy as np,pandas as pd
from motor import *
from collections import defaultdict
R=pickle.load(open(sys.argv[1],'rb'))
z=lambda s: re.sub(r'[^a-z ]',' ',unicodedata.normalize('NFKD',str(s)).encode('ascii','ignore').decode().lower()).split()
C=pd.read_parquet(''+sys.argv[2]+'/biblioteca_datos/tenis/cuotas_atp_wta_2025_2026.parquet')
C['t']=pd.to_datetime(C.start_time_utc,utc=True).astype('datetime64[ns, UTC]').astype('int64')//10**9
IX=defaultdict(list)
for r in C.itertuples():
    a,b=z(r.winner_name),z(r.loser_name)
    if len(a)>1 and len(b)>1:
        for wa in a[:-1]:
            for wb in b[:-1]: IX[frozenset((wa,wb))].append(r)
rows=[]
for e in R:
    if not e.get('X') or e['gana'] is None or e['ini']>=T('2026-10-01') or e['niv'] not in('atp','wta','gs_m','gs_f'): continue
    p=[z(x) for x in e['jug']]; hit=None
    for wa in p[0][1:] or p[0]:
        for wb in p[1][1:] or p[1]:
            for r in IX.get(frozenset((wa,wb)),[]):
                if abs(r.t-e['ini'])<30*3600: hit=(r,0 if wa in z(r.winner_name)[:-1] else 1)
    if not hit or hit[1]!=e['gana']: continue
    r,w=hit; ops=e['ml']['ops']; q={m:ultimo(ops,m,240,0) for m in(-60,-30,-10)}
    nl=[]
    for l in(0,1):
        y=float(e['gana']==l); cl=r.winner_close_prob if l==w else 1-r.winner_close_prob; op=r.winner_open_prob if l==w else 1-r.winner_open_prob
        be=r.winner_best_close_odds if l==w else r.loser_best_close_odds
        rows.append((e['ini'],(r.t-e['ini'])/60,y,cl,op,be,1+r.margin_pct/100,*[None if q[m] is None else (q[m] if l==0 else 1-q[m]) for m in(-60,-30,-10)],r.bookmakers,'RET' in str(r.score)))
d=pd.DataFrame(rows,columns='ini dt y cl op be M q60 q30 q10 nb ret'.split()); d=d.astype({c:float for c in 'q60 q30 q10 be'.split()})
d['fase']=np.where(d.ini<C1,'ENTRENO','ELEGIR'); d['cap']=np.minimum(d.be,1.04/d.cl)
print('n lados',len(d),'; dt:',{k:int(v) for k,v in (pd.cut(d.dt,[-9999,-60,-10,-.5,.5,10,60,9999]).value_counts()/2).sort_index().items()})
def f(x,cu):
    if len(x)<15: return f'n {len(x)}'
    g=x.y*x[cu]-1; return f'n {len(x):4d} p {x.cl.mean():.2f} ROI {100*g.mean():+6.1f}% z {g.mean()/g.std()*len(g)**.5:+.2f}'
d['media']=1/(d.cl*d.M); d['limpio']=d.dt.abs()<=10
for q in('q60','q30','q10'):
    for cu,u in(('media',0),('cap',.02),('be',.02)):
        for lim,s in(('hora igual ±10',d.limpio),('hora distinta',~d.limpio)):
            for fa in('ENTRENO','ELEGIR'):
                x=d[(d.fase==fa)&s&(d[q]*d[cu]-1>=u)]; print(q,cu,f'>={u}',lim,fa,f(x,cu))
print('--- control: si q10 fuera correcto, ROI esperado de media>=0'); x=d[(d.q10*d.media-1>=0)]; print(100*(x.q10*x.media-1).mean(), f(x,'media'))
x=x.assign(dif=x.q10-x.cl); print(x[['dt','cl','op','q60','q30','q10','y','ret']].describe().round(3).to_string())
print('mejor cuota / justa:', (d.be*d.cl).describe().round(3).to_dict())
for a,b in((0,1.02),(1.02,1.05),(1.05,1.1),(1.1,9)):
    x=d[(d.be*d.cl>a)&(d.be*d.cl<=b)&(d.q10*d.be-1>=.02)]; print('mejor/justa',a,b,f(x,'be'))
print('=== ¿en juego? salto |q10-q30|')
d['salto']=(d.q10-d.q30).abs()
for a,b in((0,.02),(.02,.05),(.05,.1),(.1,1)):
    for fa in('ENTRENO','ELEGIR'):
        x=d[(d.salto>=a)&(d.salto<b)&(d.fase==fa)]; print('salto',a,b,fa,'partidos',len(x)//2,'| cap>=.02',f(x[x.q10*x.cap-1>=.02],'cap'),'| media>=0',f(x[x.q10*x.media-1>=0],'media'))
