"""Apuesta de SISTEMA (todas las dobles, triples y cuádruples de N selecciones del día) + sencillas, con pago anticipado y «Combinadas aumentadas». Escrito antes de mirar (24/12/2026).
 Por qué: una doble = sencilla + sencilla + cruce; el cruce no tiene ventaja propia, SALVO el bono (+2,5 % / +5 % / +7,5 % de la ganancia). Con muchas combinaciones el bono se suma y el riesgo de los cruces se reparte.
 SUPUESTOS sin confirmar: el aumento vale para las combinadas de dentro de un sistema, y no se paga en las que solo ganan por el pago anticipado.
 Cada día: activo S = todas las sencillas EV≥1 % a su Kelly; activos D, T, C = sistema de dobles/triples/cuádruples a importe igual por línea sobre las N mejores (EV ≥ u, cuota ≤ m, un lado por partido).
 Pesos de cada día = los que más hacen crecer el saldo (media/varianza, ≥ 0) con probabilidades recortadas (70 % de la ventaja vista al coger), por simulación; después 1/4. Tope: 30 % del saldo al día y 100 € por línea.
 «Esperado» y vaivén se miden con la justa del CIERRE. Rejilla N {6,10,14} × u {-2 %,0,+1 %} × m {2,3,12}; se elige en ELEGIR la de mejor esperado/vaivén; EXAMEN solo para la elegida y la referencia (solo sencillas).
 Aprueba si en EXAMEN esperado/vaivén mejora ≥ 10 % a solo sencillas y lo real no contradice (z > −1,65). Uso: python3 -W ignore sistema_bono.py <pp.pkl> <sincub.pkl> <bono 1|0>"""
import os; os.environ['OMP_NUM_THREADS']=os.environ['OPENBLAS_NUM_THREADS']='1'
import sys,itertools,numpy as np,pandas as pd,importlib.util
from concurrent.futures import ProcessPoolExecutor
AQ0=os.path.dirname(os.path.abspath(__file__)); sp=importlib.util.spec_from_file_location('cb',AQ0+'/combinadas_bono.py'); cb=importlib.util.module_from_spec(sp); sp.loader.exec_module(cb); A,PER=cb.A,cb.PER
SB=float(sys.argv[3]) if len(sys.argv)>3 else 1.; B=np.array([0,.025,.05,.075])*SB; K=3000; NS=500; DIAS=[g for _,g in A.sort_values(['fecha','ev'],ascending=[True,False]).groupby('fecha')]
def ek(w):  # polinomios simétricos 1..4 sobre el eje de las selecciones
    e=[np.ones(w.shape[0])]+[np.zeros(w.shape[0]) for _ in range(4)]
    for j in range(w.shape[1]):
        for k in range(4,0,-1): e[k]=e[k]+e[k-1]*w[:,j]
    return e
from math import comb
def pagos(O,gana,cob):  # filas = escenarios; devuelve ganancia neta por unidad y línea de D,T,C
    n=O.shape[-1]; W,G,U=ek(O*cob),ek(O*gana),ek(gana*1.); return np.stack([(W[k]+B[k-1]*(G[k]-U[k]))/comb(n,k)-1 if n>=k else np.zeros(len(cob)) for k in(2,3,4)],1)
def dia(a):
    g,cfg,i=a; r=np.random.default_rng(i); N,u,m=cfg; out=[]
    s=g[(g.ev>=.01)&(g.O<=12)]; z=g[(g.ev>=u)&(g.O<=m)].head(N) if N else g.head(0)
    if len(s)==0 and len(z)<2: return None
    j=g.loc[s.index.union(z.index)]; O=j.O.values; e_=lambda p:O*(p+j.pm.values)-1; si,zi=j.index.isin(s.index),j.index.isin(z.index)
    p0=j.p.values; ev=e_(p0); ps=np.clip((1+np.where(ev>0,.7*ev,ev))/O-j.pm.values,.005,.99); fk=np.where(si,np.clip(ev,.01,.15)/(O-1),0); fk=fk/max(fk.sum(),1e-9)
    def act(U,p): gan=U<p; cob=U<p+j.pm.values; x=np.zeros((len(U),4)); x[:,0]=(fk*(O*cob-1)).sum(1) if si.any() else 0; x[:,1:]=pagos(O[zi],gan[:,zi],cob[:,zi]) if zi.sum()>=2 else 0; return x
    U=r.random((NS,len(j))); X=act(U,ps); mu,V=X.mean(0),np.cov(X.T); ex=[i for i in range(4) if V[i,i]>1e-9]; best=(0,np.zeros(4))
    for q in range(1,len(ex)+1):
        for c in itertools.combinations(ex,q):
            c=list(c); w=np.linalg.solve(V[np.ix_(c,c)]+1e-9*np.eye(q),mu[c])
            if (w>0).all() and mu[c]@w>best[0]: b=np.zeros(4); b[c]=w; best=(mu[c]@w,b)
    w=best[1]*.25*K; w*=min(1,.3*K/max(w.sum(),1e-9)); w=np.where(w<1,0,w)
    if w.sum()==0: return None
    Y=act(r.random((NS,len(j))),j.pc.values)@w
    gan=j.gana.values.astype(bool)[None]; cob=j.cobra.values.astype(bool)[None]; x=np.zeros((1,4)); x[:,0]=(fk*(O*cob-1)).sum(1); x[:,1:]=pagos(O[zi],gan[:,zi],cob[:,zi]) if zi.sum()>=2 else 0
    return (g.fecha.iloc[0],g.per.iloc[0],Y.mean(),Y.var(),(x@w)[0],*w,int(zi.sum()))
def corre(cfg): return cfg,pd.DataFrame([r for i,g in enumerate(DIAS) if (r:=dia((g,cfg,i)))],columns=['fecha','per','e','v','r','S','D','T','C','n'])
def res(d,p):
    d=d[d.per==p]; nm=(A[A.per==p].fecha.max()-A[A.per==p].fecha.min()).days/30.4; m=d.groupby(d.fecha.dt.to_period('M')).r.sum(); c=d.r.cumsum(); return dict(e=d.e.sum()/nm,v=np.sqrt(d.v.sum()/nm),r=d.r.sum()/nm,z=(d.r-d.e).sum()/np.sqrt(d.v.sum()),verde=100*(m>0).mean(),dv=100*(d.r>0).mean(),peor=(c-c.cummax()).min(),S=d.S.sum()/nm,D=d.D.sum()/nm,T=d['T'].sum()/nm,C=d.C.sum()/nm,dias=len(d)/nm)
def t(x,b=None): return f"esperado {x['e']:+5.0f} €/mes ± {x['v']:4.0f} (ratio {x['e']/x['v']:.3f}) · dio {x['r']:+5.0f} (z frente a lo esperado {x['z']:+.2f}) · meses verdes {x['verde']:.0f}% · días verdes {x['dv']:.0f}% · racha {x['peor']:+.0f} · apostado/mes S {x['S']:.0f} D {x['D']:.0f} T {x['T']:.0f} C {x['C']:.0f} · {x['dias']:.0f} días/mes"+(f" · A IGUAL VAIVÉN {x['e']/x['v']*b['v']:+.0f} €/mes" if b else '')
if __name__=='__main__':
    CF=[(0,0,0)]+[(N,u,m) for N in(6,10,14) for u in(-.02,0,.01) for m in(2,3,12)]
    with ProcessPoolExecutor(4) as ex: R=dict(ex.map(corre,CF))
    b=R[(0,0,0)]; print('bono',SB,'\nSOLO SENCILLAS'); [print('  ',p,t(res(b,p))) for p in PER]
    o=sorted(CF[1:],key=lambda c:-res(R[c],'ELEGIR')['e']/res(R[c],'ELEGIR')['v']); print('\nMejores en ELEGIR')
    for c in o[:4]: print(' N',c[0],f'EV≥{c[1]:.0%} cuota≤{c[2]}'); [print('   ',p,t(res(R[c],p),res(b,p))) for p in PER[:2]]
    c=o[0]; x,y=res(R[c],'EXAMEN'),res(b,'EXAMEN'); print(f'\nELEGIDA N {c[0]} EV≥{c[1]:.0%} cuota≤{c[2]} · EXAMEN',t(x,y),'→','APRUEBA' if x['e']/x['v']>=1.1*y['e']/y['v'] and x['z']>-1.65 else 'NO aprueba')
