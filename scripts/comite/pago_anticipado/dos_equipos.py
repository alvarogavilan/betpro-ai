"""Pago anticipado por los DOS lados. Escrito antes de mirar resultados (23/12/2026).
 Idea: apostar a los dos equipos en Bet365 (los dos con «2 goles arriba») y al empate donde pague más (Bet365, o Betfair con comisión y un salto peor), con importes que cobren
 lo mismo (R) pase lo que pase. Coste = 1/OL + 1/OV + 1/OE − 1. La oferta paga R extra cada vez que un equipo va 2 arriba y no gana.
 Probabilidades: las del modelo partido a partido, entrenado hasta mayo de 2024. Regla fijada: valor esperado ≥ 1 % de R y coste ≥ −1 % (por debajo, cuota desfasada).
 Aprueba si el examen (jul-2024 en adelante) da ROI > 0 con z > 1,65. Se compara con cubrir en contra en Betfair y con elegir en cada partido la mejor de las tres formas.
 «Dinero» = lo máximo que hay que tener puesto entre las dos casas. Uso: python3 dos_equipos.py <pp.pkl de partido_a_partido.py>"""
import sys,os,numpy as np,pandas as pd
AQ=os.path.dirname(os.path.abspath(__file__)); RA=os.path.join(AQ,'..','..','..'); sys.path.insert(0,AQ)
import futbol as f
F=pd.read_parquet(RA+'/biblioteca_datos/futbol/fd_europa_2005_2027.parquet'); F=F[F.Div.isin(f.DIV.values())].copy(); F['idx']=np.arange(len(F)); F=F.set_index('idx')
P=pd.read_pickle(sys.argv[1]); P=P[P.nue]; a=P[P.lado=='local'].set_index('partido'); b=P[P.lado=='visitante'].set_index('partido'); X=a.join(b[['O','L','pm','y','gana','dis']],rsuffix='v',how='inner')
X['OE']=F.B365CD.reindex(X.index).astype(float); X['BE']=F.BFECD.reindex(X.index).astype(float); assert np.allclose(F.B365CH.reindex(X.index).astype(float),X.O)
X=X[X.OE>1.01]; mes=(X.fecha.max()-X.fecha.min()).days/30.4
up=lambda l: np.select([l<2,l<3,l<4,l<6,l<10],[.01,.02,.05,.1,.2],.5)
TOP=['E0','E1','SP1','D1','I1','F1','P1','N1','SP2','D2','I2','F2','B1','T1','SC0','G1']
def formas(c,nt):
    x=X.copy(); e=x.BE-nt*up(x.BE); eb=1+(e-1)*(1-c); x['oe']=np.where(eb.fillna(0)>x.OE,eb,x.OE); x['enbf']=eb.fillna(0)>x.OE
    x['coste']=1/x.O+1/x.Ov+1/x.oe-1; x['ev3']=x.pm+x.pmv-x.coste; x['pn3']=x.y+x.yv-x.coste; x['cap3']=1+x.coste
    for s,o,l,p,y in(('l','O','L','pm','y'),('v','Ov','Lv','pmv','yv')):
        L=x[l]+nt*up(x[l]); k=1/(L-c); ql=-1/x[o]+k*(1-c); x['ev'+s]=ql+x[p]; x['pn'+s]=ql+x[y]; x['cap'+s]=1/x[o]+k*(L-1); x['q'+s]=ql
        m=~((x['ev'+s]>=.01/x[o]*1)&(x['q'+s]<=.01/x[o])&(x[o]<12)); x.loc[m,'ev'+s]=np.nan      # misma regla de siempre: 1 % del importe en Bet365
    x.loc[~((x.ev3>=.01)&(x.coste>=-.01)),'ev3']=np.nan; return x
def ln(t,pn,ev,cap,fe):
    n=len(pn)
    if n<20: print(f'{t:52} n {n}'); return
    pn,ev,cap=(np.asarray(v,float) for v in(pn,ev,cap)); m=pd.Series(400*pn/cap,index=pd.DatetimeIndex(np.asarray(fe))).groupby(lambda d:d.to_period('M')).sum()
    print(f"{t:52} n {n:5} ({n/mes:5.1f}/mes) EV {100*ev.mean():+.2f}% real {100*pn.mean():+.2f}% z {pn.mean()/pn.std()*n**.5:+.2f} · salta {100*(pn>.5).mean():.1f}% · con 400 € puestos: EV {400*(ev/cap).sum()/mes:+.0f} real {400*(pn/cap).sum()/mes:+.0f} €/mes · meses verdes {100*(m>0).mean():.0f}% de {len(m)}")
for c in(.05,.02):
    for nt in(1,0):
        x=formas(c,nt); print(f'\n## comisión {c:.0%}, {nt} salto peor (EV y real en % de lo que se cobra)')
        for nom,g in(('todas las ligas',x),('16 primeras y segundas',x[x.Div.isin(TOP)])):
            z=g[g.ev3.notna()]; ln(f'dos equipos + empate · {nom}',z.pn3,z.ev3,z.cap3,z.fecha)
            q=pd.concat([g[g['ev'+s].notna()][['fecha','ev'+s,'pn'+s,'cap'+s]].set_axis(['fecha','ev','pn','cap'],axis=1) for s in'lv']); ln(f'en contra en Betfair · {nom}',q.pn,q.ev,q.cap,q.fecha)
            E=np.c_[(g.ev3/g.cap3),(g.evl/g.capl),(g.evv/g.capv)]; ok=np.isfinite(E).any(1); i=np.nanargmax(np.where(np.isfinite(E),E,-9)[ok],1); h=g[ok]; r=np.arange(len(h))
            pk=lambda v:pd.Series(np.c_[h[v+'3'],h[v+'l'],h[v+'v']][r,i],index=h.index); ln(f'LA MEJOR de las tres · {nom}',pk('pn'),pk('ev'),pk('cap'),h.fecha)
        if c==.05 and nt==1:
            z=x[x.ev3.notna()]; print('  coste medio',round(100*z.coste.mean(),2),'% · promo esperada',round(100*(z.pm+z.pmv).mean(),2),'% real',round(100*(z.y+z.yv).mean(),2),'% · empate en Betfair',round(100*z.enbf.mean()),'%')
            print(z.groupby('Div').agg(n=('pn3','size'),ev=('ev3','mean'),real=('pn3','mean')).mul([1,100,100]).round(1).sort_values('n',ascending=False).head(12).T.to_string()); print(z.groupby(z.fecha.dt.to_period('Q')).agg(n=('pn3','size'),real=('pn3','mean')).mul([1,100]).round(1).T.to_string())
print('\nMargen de Bet365 al cierre (1X2), mediana por liga:',(1/X.O+1/X.Ov+1/X.OE-1).mul(100).groupby(X.Div).median().round(1).sort_values().to_dict())
