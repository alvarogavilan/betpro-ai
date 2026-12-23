"""Intento de tumbar sin_cubrir.py. El EXAMEN tal como se escribió NO aprobó (+1,1 %, z 0,51) y su EV medio (+22 %) delata precios de Betfair sin dinero detrás. Esto es una segunda mirada, y se dice.
 Limpieza (fijada por calidad del dato, sin mirar ganancias): suma 1/cuota de la fuente justa entre 0,995 y 1,03 (Betfair) o 1,00 y 1,08 (Pinnacle); si están las dos, la media.
 Vara de poca variación: EV al CIERRE = O temprana · (p justa del cierre + pm) − 1. Si la regla es buena, sigue siendo > 0 cuando el mercado ya está formado.
 Uso: python3 sin_cubrir_dudas.py <pp.pkl> <sincub.pkl>"""
import sys,os,numpy as np,pandas as pd
AQ=os.path.dirname(os.path.abspath(__file__)); RA=os.path.join(AQ,'..','..','..'); sys.path.insert(0,AQ)
import futbol as f
R=pd.read_pickle(sys.argv[2]); T=R['temprana'].copy()
F=pd.read_parquet(RA+'/biblioteca_datos/futbol/fd_europa_2005_2027.parquet'); F=F[F.Div.isin(f.DIV.values())].copy(); F['idx']=np.arange(len(F)); F=F.set_index('idx')
loc=(T.lado=='local').values
def pot(o):
    q=1/np.array(o); lo,hi=np.full(q.shape[1],.5),np.full(q.shape[1],2.)
    for _ in range(45): m=(lo+hi)/2; b=(q**m).sum(0)>1; lo=np.where(b,m,lo); hi=np.where(b,hi,m)
    return (q**((lo+hi)/2))[0]
def fuente(pre,a,b):
    o=[F[pre+x].reindex(T.partido).astype(float).values if pre+x in F else np.full(len(T),np.nan) for x in 'HDA']; o=[np.where(loc,o[0],o[2]),o[1],np.where(loc,o[2],o[0])]; s=sum(1/x for x in o); return np.where((s>=a)&(s<=b),pot(np.nan_to_num(o,nan=2.)),np.nan)
with np.errstate(all='ignore'):
    pt=np.nanmean([fuente('PS',1,1.08),fuente('BFE',.995,1.03)],0); pc=np.nanmean([fuente('PSC',1,1.08),fuente('BFEC',.995,1.03)],0)
T['p']=pt; T['pc']=pc; T['ev']=T.O*(T.p+T.pm)-1; T['evc']=T.O*(T.pc+T.pm)-1; T=T[np.isfinite(T.ev)]; T['k']=T.ev/(T.O-1)
def z_(v): return v.mean()/v.std()*len(v)**.5
def ln(t,z):
    n=len(z)
    if n<30: print(f'  {t:44} n {n}'); return
    ms=max((z.fecha.max()-z.fecha.min()).days/30.4,1); m=z.groupby(z.fecha.dt.to_period('M')).pn.sum(); c=z.evc.dropna(); print(f"  {t:44} n {n:6} ({n/ms:5.1f}/mes) EV {100*z.ev.mean():+.1f}% · EV al cierre {100*c.mean():+.2f}% (z {z_(c):+.1f}) · real {100*z.pn.mean():+.2f}% z {z_(z.pn):+.2f} · €/mes a 100 €: cierre {100*c.mean()*n/ms:+.0f} real {100*z.pn.sum()/ms:+.0f}")
A=T[(T.O<=12)]; per=('ENTRENO','ELEGIR','EXAMEN')
print('REGLA ELEGIDA (EV≥1 %, cuota≤12) CON DATO LIMPIO'); S=A[A.ev>=.01]
for k in per: ln(k,S[S.per==k])
print('\nMÁS EXIGENTE');
for e in(.02,.03,.05):
    for k in per: ln(f'EV≥{e:.0%} {k}',A[(A.ev>=e)&(A.per==k)])
print('\nPOR CUOTA (EV≥1 %)')
for a,b in((1,2),(2,3),(3,5),(5,12)):
    for k in per: ln(f'cuota {a}-{b} {k}',S[(S.O>a)&(S.O<=b)&(S.per==k)])
print('\n¿ACIERTA LA ESTIMACIÓN? por EV previsto (todos los años)'); q=pd.cut(S.ev,[.01,.02,.03,.05,.08,.15,9]); print(S.groupby(q,observed=True).agg(n=('pn','size'),ev=('ev','mean'),cierre=('evc','mean'),real=('pn','mean')).mul([1,100,100,100]).round(1).T.to_string())
print('\nPor año'); print(S.groupby(S.fecha.dt.year).agg(n=('pn','size'),cierre=('evc','mean'),real=('pn','mean')).mul([1,100,100]).round(1).T.to_string())
print('\nDINERO: saldo inicial fijo cada mes (lo ganado se retira), importe = fracción de Kelly, tope 100 € y como mucho el 60 % del saldo por día; máx. N apuestas al día (las de más ventaja)')
Z=S.sort_values(['fecha','k'],ascending=[True,False]); Z['r']=Z.groupby('fecha').cumcount(); ME=Z[Z.fecha>='2019-07-01']
for K in(1000,3000,5000):
    for fr in(.25,.5):
        for N in(5,10,999):
            z=ME[ME.r<N]; st=np.minimum(100,fr*K*z.k.values); t=pd.Series(st,index=z.index).groupby(z.fecha).transform('sum').values; st=st*np.minimum(1,.6*K/t); st=np.where(st<2,0,st)
            nm=ME.fecha.dt.to_period('M').nunique(); pn=pd.Series(st*z.pn.values,index=z.index); m=pn.groupby(z.fecha.dt.to_period('M')).sum(); d=pn.groupby(z.fecha).sum(); cu=d.cumsum(); y=pn.groupby(z.fecha.dt.year).sum(); ce=np.nansum(st*z.evc.values)
            print(f"  saldo {K:5} € · Kelly×{fr:<4} · máx {N:3}/día → {(st>0).sum()/nm:5.0f} apuestas/mes de {st[st>0].mean():3.0f} € · según cierre {ce/nm:+5.0f} · real {pn.sum()/nm:+5.0f} €/mes · días verdes {100*(d>0).mean():.0f}% · meses verdes {100*(m>0).mean():.0f}% · peor mes {m.min():+.0f} · peor racha {(cu-cu.cummax()).min():+.0f} € · años verdes {(y>0).sum()}/{len(y)}")
