from fase1 import *
S0=1.749; RS={'C1 MLB':4.5,'C2 F5':3.4,'C3 NCAAF':17,'C6a WNBA':17,'C6e univ. femenino':17}
for m in RS:
    d=T[(T.m==m)].copy(); E=d.fase==0; e=d.res-d.L; sd=e[E].std(); d['y']=(e/sd).clip(-2,2); cs=d.sd if d.sd.notna().any() else pd.Series(d.L[E].std(),d.index); W=d.dT.notna().any()
    X=np.c_[np.ones(len(d)),(d.L-d.c)/cs]; 
    if W: X=np.c_[X,d.dT/5,d.dw.clip(-20,20)/10]
    R=np.diag([0]+[50]*(X.shape[1]-1)); fit=lambda k:np.linalg.solve(X[k].T@X[k]+R,X[k].T@d.y.values[k]); k=E.values; b=fit(k); p=X@b; lo,hi=np.quantile(p[k],[.1,.9]); po=p.copy(); cortes={}
    d['bajo'],d['alto']=p<=lo,p>=hi
    gr=d.temp if d.temp[k].nunique()>1 else d.dia.str[:7]
    for y in gr[k].unique():
        v=(gr==y).values&k; h=k&~v; bb=fit(h); q=X@bb; l,a=np.quantile(q[h],[.1,.9]); d.loc[v,'bajo'],d.loc[v,'alto']=(q<=l)[v],(q>=a)[v]
    print('\n##',m,'sd',round(sd,1),'coef [1, línea, temp, viento]',b.round(4))
    for mas,c in((False,'bajo'),(True,'alto')):
        q=d[d[c].astype(bool)&(d.fase<2)]; u=g(q,mas); a=[r(u[q.fase==f],q.dia[q.fase==f],True) for f in(0,1)]; ok=all(x[1]>0 and x[2]>=1 for x in a); print('  ','Más  ' if mas else 'Menos',' | '.join(r(u[q.fase==f],q.dia[q.fase==f]) for f in(0,1)),'PASA' if ok else 'no pasa')
        if ok and m not in('C2 F5','C6e univ. femenino'):
            z=d[d[c].astype(bool)&(d.fase==2)]; uc=g(z,mas); print('      CIEGO',r(uc,z.dia),'| media peor',r(g(z,mas,.5),z.dia),'| sin lo activo',r(uc[z.act!=True],z.dia[z.act!=True]),{int(y):r(v,z.dia[v.index]) for y,v in uc.groupby(z.temp)})
