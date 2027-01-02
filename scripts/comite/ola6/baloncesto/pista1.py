import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from base import S; from comun import *
N=pd.read_pickle(S+'neutral.pkl'); N['s']=N.sp.abs(); N['mes']=N.dia.dt.month; P=N[N.m<=-3.19].sort_values(['dia','utc','id']).copy(); K={0:1.87,2:1.72,4:1.58}; MIN={0:1.87,2:1.72,4:1.60}
W=lambda x,k:(x.pts<x.to+k,x.pts!=x.to+k); EP=[('conjunto',lambda x:x.f>0),('antigua',lambda x:x.f==1),('reciente',lambda x:x.f==2)]
print('sin hándicap:',P.s.isna().sum(),'| temporadas',P.temp.min(),P.temp.max())
print('=== GRUPOS  época | línea normal a cuota de casa | +0 a 1,87 | +2 a 1,72 | +4 a 1,58')
for g,h in [('TODO',lambda x:x.pts>0)]+GR:
    for e,ef in EP: x=P[h(P)&ef(P)]; print(f'{g if e=="conjunto" else "":14s} {e:8s} | {m(*W(x,0),x.q)} | {m(*W(x,0),K[0])} | {m(*W(x,2),K[2])} | {m(*W(x,4),K[4])}')
print('=== TEMPORADAS'); 
for t,x in P.groupby('temp'): print(t,'|',m(*W(x,0),x.q),'| +4',m(*W(x,4),K[4]))
print('=== CONTROL: todos los neutrales con memoria normal (> -3,19), Menos +0 a cuota de casa / +4, por hándicap')
for g,h in GR[:6]:
    for e,ef in EP: x=N[(N.m>-3.19)&h(N)&ef(N)]; print(f'{g:10s} {e:8s} | {m(*W(x,0),x.q)} | {m(*W(x,4),K[4])}')
print('=== EXTRAPOLACIÓN (rango 1-99 % de los neutrales ≤2019 con memoria)')
A=N[(N.f==1)&N.m.notna()]; R=P[P.f==2]
for v,n in(('m','memoria'),('peso','partidos previos (con olvido)'),('to','total'),('s','hándicap')):
    a,b=A[v].quantile([.01,.99]); fu=(P[v]<a)|(P[v]>b); print(f'{n:30s} rango {a:6.1f} a {b:6.1f} | fuera: antigua {fu[P.f==1].mean():.1%}, reciente {fu[P.f==2].mean():.1%} | fuera +0 {m(*W(P[fu],0),P.q[fu])} +4 {m(*W(P[fu],4),K[4])} | dentro +0 {m(*W(P[~fu],0),P.q[~fu])} +4 {m(*W(P[~fu],4),K[4])}')
print('=== ESCALÓN a precio real (Kalshi) y a la cuota mínima con la línea exacta del aviso')
for e,ef in EP:
    x=P[ef(P)]; base=np.floor(x.to-.5)+.5
    for k in(0,2,4):
        w,n=W(x,k); print(f'{e:8s} +{k} real {K[k]} acierta {100*w.sum()/n.sum():.1f}% {ficha(pago(w,n,K[k]),x.dia)}')
    for k in(0,2,4):
        w=x.pts<base+k; n=w|True; print(f'{e:8s} +{k} MÍN  {MIN[k]:.2f} acierta {100*w.mean():.1f}% {ficha(pago(w,n,MIN[k]),x.dia)}')
