import sys; sys.argv=['x']
import pandas as pd,re,collections as C,numpy as np
src=open('/home/user/ag_datos/ola6/mesa/prog/b_enlace.py').read().split('R=[]')[0]; exec(src)
e=pd.read_pickle(B+'enlace.pkl'); R=pd.read_pickle(B+'result.pkl')
R['ta']=R.a.map(tok);R['tb']=R.b.map(tok)
# jugador -> fuente
J=C.defaultdict(C.Counter)
for r in R.itertuples():
    for t in(r.ta,r.tb):
        for x in t[0]: J[x][r.f+':'+r.lig[:14]]+=1
def liga(n):
    t=tok(n)[0]; c=C.Counter()
    for x in t:
        for k,v in J.get(x,{}).items(): c[k]+=v
    return c.most_common(1)[0][0] if c else 'nadie'
e['coma']=e.s0.str.contains(',').astype(int)+e.s1.str.contains(',').astype(int)
e['l0']=e.s0.map(liga);e['l1']=e.s1.map(liga); e['lx']=np.where(e.l0==e.l1,e.l0,e.l0+'|'+e.l1)
n=e.assign(en=e.nc>0); print(n.groupby(['coma','lx']).en.agg(['count','sum']).sort_values('count',ascending=False).head(25))
# mismos dos jugadores en otra hora
u=e[(e.nc==0)].sample(1500,random_state=2); t=C.Counter(); ej=[]
ini=R.ini.values
for r in u.itertuples():
    p,q=tok(r.s0),tok(r.s1); t0=r.cubo.timestamp()
    c=[(round((ini[i]-t0)/3600,2)) for i in range(len(R)) if abs(ini[i]-t0)<30*3600 and (igual(p,R.ta[i]) and igual(q,R.tb[i]) or igual(p,R.tb[i]) and igual(q,R.ta[i]))] if r.coma<2 or 1 else []
    t[round(min(c,key=abs)) if c else 'no']+=1
print(t.most_common(20))
w=C.Counter(); 
for r in e.itertuples():
    for s in(r.s0,r.s1): w[s]+=1
print(w.most_common(40))
