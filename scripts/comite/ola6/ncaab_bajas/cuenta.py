"""Sin líneas ni ganancias: cuántas veces acierta «faltó el anterior → falta hoy», tamaño de los efectos y si el efecto es real en los marcadores."""
import numpy as np,pandas as pd
for L,y1 in(('m',2015),('w',2021),('wnba',2021)):
    P=pd.read_pickle(f'datos/V_{L}.pkl'); G=pd.read_pickle(f'datos/G_{L}.pkl'); P['temp']=G.temp.values[P.gi]; P['ok']=G.ok.values[P.gi]; n=len(G); ix=np.arange(n)^1; gi=P.gi.values
    q=P[P.ok&(P.gp>=5)&(P.falt<=29)&(P.temp<=y1)]
    print('\n',L,'% que NO juega hoy según partidos seguidos ya perdidos (solo ENTRENO)')
    b=pd.cut(q.am,[0,10,15,20,25,45],right=False); f=pd.cut(q.falt,[-1,0,1,2,4,10,29]); print((100*(1-q.groupby([b,f],observed=True).ju.mean())).unstack().round(0).to_string()); print(q.groupby([b,f],observed=True).size().unstack().to_string())
    s=q[(q.falt>=1)&(q.falt<=10)]; rep=s[s.am>=15]; print('titular≥50%: falta hoy tras faltar 1:',round(1-rep[(rep.stt>=.5)&(rep.falt==1)].ju.mean(),3))
    print('efecto total por jugador ≥20 min, percentiles',P.ef_t[(P.am>=20)&(P.gp>=5)].quantile([.02,.1,.5,.9,.98]).round(2).tolist(),'margen',P.ef_m[(P.am>=20)&(P.gp>=5)].quantile([.02,.1,.5,.9,.98]).round(2).tolist())
    B=(P.gp>=5)&(P.am>=15)&P.ok
    def s_(k,c): x=np.bincount(gi,np.where(k,P[c],0.),n); return x
    T=G.Y.values+G.Y.values[ix]; M=G.Y.values-G.Y.values[ix]; cs=G.casa.values&(G.temp.values<=y1)&np.isfinite(T)
    for nm,k in(('A1 faltó ya ≥1',B&P.falt.between(1,10)),('A2 faltó ya ≥2',B&P.falt.between(2,10)),('E estreno',B&(P.falt==0)&~P.ju),('H faltó y falta',B&P.falt.between(1,10)&~P.ju),('faltó y SÍ juega',B&P.falt.between(1,10)&P.ju),('vuelve tras ≥4',B&P.falt.between(4,29)&P.ju)):
        xt=s_(k,'ef_t'); xm=s_(k,'ef_m'); xt=xt+xt[ix]; xm=xm-xm[ix]
        # total real ~ fuerza con quien está de verdad + b*x  (b=-1 si falta y el efecto está bien medido; se compara contra el modelo con equipo COMPLETO)
        full_t=s_(P.emn>0,'ef_t') if 0 else None
        ct=(G.adj_t.values+G.adj_t.values[ix]); cm=G.adj_m.values-G.adj_m.values[ix]
        # el modelo adj ya descuenta a quien no juega: se le devuelve el efecto de los ausentes
        aus=~P.ju&(P.falt<=10)&(P.emn>0); at=s_(aus,'ef_t'); am_=s_(aus,'ef_m'); ct=ct+at+at[ix]; cm=cm+am_-am_[ix]
        kk=cs&np.isfinite(ct)
        def reg(y,c,x): A=np.c_[np.ones(kk.sum()),c[kk],x[kk]]; b,*_=np.linalg.lstsq(A,y[kk],rcond=None); r=y[kk]-A@b; se=np.sqrt(r.var()*np.linalg.inv(A.T@A)[2,2]); return f'{b[2]:+.2f} ± {se:.2f}'
        cc=G.casa.values&np.isfinite(T)
        print(f'{nm:18s} efecto real en total {reg(T,ct,xt)} margen {reg(M,cm,xm)} | partidos ENTRENO |xt|≥1,1.5,2,3,4:',[int((np.abs(xt)[cs]>=c).sum()) for c in(1,1.5,2,3,4)],'|xm|≥1,2,3,4:',[int((np.abs(xm)[cs]>=c).sum()) for c in(1,2,3,4)])
