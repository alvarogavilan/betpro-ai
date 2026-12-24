"""¿Cuánto suman las combinadas con bono a las sencillas con pago anticipado, CON EL MISMO SALDO Y EL MISMO RIESGO? Intento de tumbar combinadas_bono.py (24/12/2026).
 Importe = fr de Kelly con EV recortado a [1 %, 15 %], tope 100 €, y como mucho el 30 % del saldo por día. «Esperado» = EV con la justa del cierre. Saldo fijo (lo ganado se retira).
 Comparación justa: cada cartera se escala para que el vaivén mensual ESPERADO (calculado con las probabilidades, no con lo que pasó) sea igual al de las sencillas.
 Uso: python3 -W ignore combinadas_dinero.py <pp.pkl> <sincub.pkl>"""
import sys,os,numpy as np,pandas as pd
AQ0=os.path.dirname(os.path.abspath(__file__)); import importlib.util
sp=importlib.util.spec_from_file_location('cb',AQ0+'/combinadas_bono.py'); cb=importlib.util.module_from_spec(sp); sp.loader.exec_module(cb); A,arma,PER,BON=cb.A,cb.arma,cb.PER,cb.BON
s=A[(A.ev>=.01)&(A.O<=12)]; SEN=pd.DataFrame(dict(fecha=s.fecha,per=s.per,O=s.O,ev=s.ev,evc=s.evc,pcob=s.pc+s.pm,cobra=s.cobra.astype(bool),pn=s.pn))
def sinbono(d): d=d.copy(); d['pn']=d.cobra*d.O-1; d['evc']=d.O*d.pcob-1; return d
P={'sencillas EV≥1 %':SEN,'dobles EV≥0 (la elegida)':arma(2,0,12),'dobles EV≥0 sin el bono':sinbono(arma(2,0,12)),'dobles cuota≤3':arma(2,0,3),'dobles cuota≤2':arma(2,0,2),'triples cuota≤3':arma(3,0,3),'cuádruples cuota≤3':arma(4,0,3)}
def importe(d,K,fr=.25):
    st=np.minimum(100,fr*K*d.ev.clip(.01,.15).values/(d.O.values-1)); t=pd.Series(st).groupby(d.fecha.values).transform('sum').values; return st*np.minimum(1,.3*K/t)
def mide(d,st,nm):
    e=(st*d.evc).sum()/nm; v=np.sqrt((st**2*d.pcob*(1-d.pcob)*d.O**2).sum()/nm); g=pd.Series(st*d.pn.values,index=d.fecha.values); m=g.groupby(g.index.to_period('M')).sum(); c=g.groupby(level=0).sum().cumsum(); return dict(n=len(d)/nm,imp=st.mean(),e=e,v=v,r=g.sum()/nm,verde=100*(m>0).mean(),ac=100*d.cobra.mean(),peor=(c-c.cummax()).min())
K=3000
if __name__=='__main__':
    for k in PER:
        nm=(A[A.per==k].fecha.max()-A[A.per==k].fecha.min()).days/30.4; print(f'\n{k} · saldo {K} €, 1/4 de Kelly'); b=None
        for t,d in P.items():
            d=d[d.per==k]; x=mide(d,importe(d,K),nm); b=b or x; q=x['e']/x['v']; print(f"  {t:26} {x['n']:5.0f}/mes · {x['imp']:5.1f} € · acierta {x['ac']:4.1f}% · esperado {x['e']:+6.0f} €/mes ± {x['v']:4.0f} · dio {x['r']:+6.0f} · meses verdes {x['verde']:.0f}% · racha {x['peor']:+6.0f} · esperado/vaivén {q:.3f} · AL MISMO RIESGO que sencillas {q*b['v']:+.0f} €/mes")
        # suma de sencillas + combinada, contando que comparten partidos: simulación con las probabilidades
    print('\n¿Se equivoca la estimación? Acierto previsto (con la justa del cierre) frente a real, dobles EV≥0'); d=arma(2,0,12); q=pd.qcut(d.pcob,8); print(d.groupby(q,observed=True).agg(n=('O','size'),prev=('pcob','mean'),real=('cobra','mean'),cuota=('O','mean'),ROI=('pn','mean'),esp=('evc','mean')).mul([1,100,100,1,100,100]).round(1).to_string())
    print('\nPor año, dobles EV≥0'); print(d.groupby(d.fecha.dt.year).agg(n=('O','size'),esp=('evc','mean'),real=('pn','mean')).mul([1,100,100]).round(1).T.to_string())
