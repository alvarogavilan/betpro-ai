import pandas as pd,numpy as np
D='/home/user/ag_datos/'; T=pd.concat([pd.read_pickle(D+f) for f in('vuni/x2.pkl','ola3_campos67/x3.pkl','campos33/x14.pkl')]).drop_duplicates('id'); T['dia']=T.dd.astype(str)
T=T[T.op.notna()&T.dv.notna()&T.dt.notna()&T.pts.notna()]; c=T.dt/1.8; S=T.dv/10+c/7.8; act=(T.dv<=-10)|(c<=-7.8)
def g(d,x=0,q=1.87): L=d.op+x; q=q if not isinstance(q,str) else d[q].where(d[q].between(1.6,2.3),1.87); return pd.Series(np.where(d.pts<L,q-1,np.where(d.pts==L,0,-1.)),index=d.index)
def r(d,**k):
    if len(d)<5: return f'n {len(d)}'
    x=g(d,**k); m=x.mean(); s=(x-m).groupby(d.dia).sum(); w=(d.pts!=d.op).sum(); return f'n {len(d):4d} ROI {100*m:+6.1f}% z {m*len(d)/np.sqrt((s**2).sum()):5.2f} acierta {100*(d.pts<d.op).sum()/w:.1f}% dias {d.dia.nunique()}'
print('partidos',len(T),T.groupby('y').size().to_dict(),'activas',act.sum(),r(T[act]))
R={'A1':(S<=-1)&~act,'A2':(S<=-1)&~act&(T.dv<=-3)&(c<=-2.3)}; ok={}
for k,m in R.items():
    for y in(2024,2025): print(k,y,r(T[m&(T.y==y)]))
    print(k,'2026 n',(m&(T.y==2026)).sum(),'(cerrado)')
print('fuera de todo, Menos 2024-25',r(T[~act&(S>-1)&(T.y<2026)]))
import sys
if 'ciego' in sys.argv:
    for k in sys.argv[2:]:
        m=R[k]; print(k,'CIEGO 2026',r(T[m&(T.y==2026)])); print(' total',r(T[m])); print(' media peor',r(T[m],x=-.5)); print(' cuota real',r(T[m],q='cu'))
print('A3 activas por S:'); 
for a,b in((-9,-2.5),(-2.5,-2),(-2,-1.5),(-1.5,-1),(-1,9)): print(f'  S {a}..{b}',r(T[act&(S>a)&(S<=b)]))
