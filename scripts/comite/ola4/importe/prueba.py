"""Prueba por mitades y conjunta (PROTOCOLO.md). Uso: prueba.py → P.pkl"""
import numpy as np,pandas as pd
T=pd.read_pickle('T.pkl'); ORD=['viento','arbitros','pista','descanso','calor','raro','contra','suma','primavera','cero','vuelo']
DEP=dict(viento='nfl',arbitros='ncaab',pista='ncaab',descanso='ncaab',calor='mlb',vuelo='mlb',raro='uni',contra='uni',suma='uni',primavera='pre',cero='ncaaf'); T['cl']=T.m.map(DEP)+T.dia
def roi(u,cl):
    u=np.asarray(u,float); n=len(u)
    if n<8: return n,np.nan,np.nan
    m=u.mean(); e=pd.Series(u-m).groupby(np.asarray(cl)).sum(); return n,100*m,m*n/np.sqrt((e**2).sum())
def dif(g,f):   # fuerte − débil, error agrupado por día
    a,b=g.u[f],g.u[~f]; d=a.mean()-b.mean(); w=np.where(f,(g.u-a.mean())/len(a),-(g.u-b.mean())/len(b)); se=np.sqrt((pd.Series(w).groupby(g.cl.values).sum()**2).sum()); return d,se,w
def tx(r): return f'{r[0]:5d} {r[1]:+6.1f} % z {r[2]:+.2f}'
def conjunta(T,q=.5,post=True,ver=True,excl=()):
    W=[];R=[]
    for m in ORD:
        if m in excl: continue
        g=T[T.m==m]; c=g.s[~g.post].quantile(1-q); x=(g[g.post] if post else g).reset_index(drop=True); f=(x.s>=c).values
        if f.sum()<10 or (~f).sum()<10: continue
        d,se,w=dif(x,f); R.append((m,c,roi(x.u[f],x.cl[f]),roi(x.u[~f],x.cl[~f]),d,se,f.mean())); W.append(pd.DataFrame(dict(cl=x.cl,w=w/se**2)))
        if ver: a=g[~g.post]; fa=a.s>=c; print(f'{m:10s} corte {c:7.2f} | ENTRENO fuerte {tx(roi(a.u[fa],a.cl[fa]))} débil {tx(roi(a.u[~fa],a.cl[~fa]))} | POSTERIOR fuerte {tx(R[-1][2])} débil {tx(R[-1][3])} | dif {100*d:+6.1f} ± {100*se:.1f} z {d/se:+.2f} | fuertes {f.mean():.0%}')
    P=sum(1/r[5]**2 for r in R); d=sum(r[4]/r[5]**2 for r in R)/P; se=np.sqrt((pd.concat(W).groupby('cl').w.sum()**2).sum())/P; return d,se,d/se,R
if __name__=='__main__':
    d,se,z,R=conjunta(T); print(f'\nPRUEBA PRINCIPAL (posterior, mitades): diferencia {100*d:+.1f} puntos ± {100*se:.1f}, z {z:+.2f}; en {sum(r[4]>0 for r in R)} de {len(R)} métodos gana más la fuerte'); pd.to_pickle(R,'P.pkl')
    q=sum((r[4]-d)**2/r[5]**2 for r in R); print('heterogeneidad Q',round(q,1),'con',len(R)-1,'grados')
    for n,k in(('tercio más fuerte',dict(q=1/3)),('todos los años',dict(post=False)),('tercio, todos los años',dict(q=1/3,post=False)),('sin árbitros',dict(excl=('arbitros',))),('sin contra ni suma ni raro',dict(excl=('contra','suma','raro')))): a=conjunta(T,ver=False,**k); print(f'  informativo {n}: {100*a[0]:+.1f} ± {100*a[1]:.1f} z {a[2]:+.2f}',{r[0]:f'{100*r[4]:+.0f} (z {r[4]/r[5]:+.1f})' for r in a[3]})
    # pendiente continua: rango de la fuerza dentro del método (0 a 1), centrado por método
    for n,x in(('posterior',T[T.post]),('todo',T)):
        x=x.copy(); x['r']=x.groupby('m').s.rank(pct=True); x['rc']=x.r-x.groupby('m').r.transform('mean'); x['v']=1/x.groupby('m').u.transform('var'); x['uc']=x.u-x.groupby('m').u.transform('mean'); b=(x.v*x.rc*x.uc).sum()/(x.v*x.rc**2).sum(); e=(x.v*x.rc*(x.uc-b*x.rc)).groupby(x.cl).sum(); s=np.sqrt((e**2).sum())/(x.v*x.rc**2).sum(); print(f'  pendiente {n}: de la más débil a la más fuerte {100*b:+.1f} ± {100*s:.1f} puntos, z {b/s:+.2f}')
    print('peso de cada método en la principal',{r[0]:f'{(1/r[5]**2)/sum(1/k[5]**2 for k in R):.0%}' for r in R})
