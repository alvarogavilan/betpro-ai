exec(open('ronda3.py').read().split("def pend")[0])
for D in(S,K): D['x']=D.trio*(D.amar<=10)
E=S[S.temp<=2014]; co,*_=np.linalg.lstsq(np.c_[np.ones(len(E)),E.pm,E.x],E.z.clip(-30,30),rcond=None); print('recta',co.round(3).tolist(),'fecha máx. Kalshi',K.fecha.max())
for D in(S,K): D['p']=co[0]+co[1]*D.pm+co[2]*D.x
f=np.where(S.temp<=2014,1,np.where(S.temp<=2017,2,3)); ep=S.p[f==1]
for q in(.1,.05):
    for s in(1,-1):
        c=ep.quantile(1-q if s>0 else q); m=(S.p*s>=c*s)&~S.a2; u=np.where(m,paga(S.z*s),np.nan); ok=reg(f'{"Más" if s>0 else "Menos"} {int(q*100)} % nuevas (corte {c:+.2f})',u,f,S.fecha,abrir=True,anyo=S.temp.values)
        if ok:
            k=(K.p*s>=c*s)&~K.a2; v=K.mas if s>0 else K.men; print('      medio punto peor 2018-21',tx(est(np.where(m&(f==3),paga(S.z*s-.5),np.nan),S.fecha)),'| Kalshi',tx(est(v[k],K.fecha[k])),{t:tx(est(g.values,K.fecha[g.index])) for t,g in v[k].groupby(K.temp)})
