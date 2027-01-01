"""NFL: ¿mejora la regla activa con eje o rareza, a igual número de apuestas? Uso: nfl.py <dir datos>"""
import sys,json,numpy as np,pandas as pd
O=sys.argv[1]; P=pd.read_pickle(O+'/m.pkl'); N=P[(P.lg=='nfl')&P.V.notna()&P.V2.notna()&P.nV.notna()].copy(); N['um']=np.where(N.pts<N.L,.87,np.where(N.pts>N.L,-1.,0.)); N['u5']=np.where(N.pts<N.L+5,.48,np.where(N.pts>N.L+5,-1.,0.)); a=np.radians(N.eje)
C2,A2=abs(N.u2*np.cos(a)-N.v2*np.sin(a)),abs(N.u2*np.sin(a)+N.v2*np.cos(a)); N['mV']=np.minimum(N.V,N.V2); N['mC']=np.minimum(N.C,C2); N['mA']=np.minimum(N.A,A2); N['mrV'],N['mrC']=N.mV-N.nV,N.mC-N.nC; N['act']=N.mV>=10; ang=np.degrees(np.arctan2(N.C,N.A)); EP=[('2007-12',N.temp<=2012),('2013-19',N.temp.between(2013,2019)),('2021-26',N.temp>=2021)]
def tx(d,u='um'):
    d=d[u]; n=len(d); return f'n {n:4d} ac {100*(d>0).sum()/max(1,(d!=0).sum()):4.1f} {100*d.mean():+6.1f}% z {d.mean()/(d.std()/n**.5):+.2f}' if n>9 else f'n {n}'
def fila(k,f,X,u='um'): print(f'{k:34s}',' | '.join(tx(X[f&e.reindex(X.index)],u) for _,e in EP),'| TODO',tx(X[f],u))
print('épocas',[e for e,_ in EP]); fila('activa (todos los estadios)',N.act,N); fila('  línea segura +5 a 1,48',N.act,N,'u5'); fila('sin señal, Menos',~N.act,N); X=N[N.eje.notna()].copy(); print('\nMismo número de apuestas por época, estadios con eje:'); fila('activa',X.act,X)
for c,n in(('mC','más cruzado'),('mA','más a lo largo (placebo 90°)'),('mrV','más raro'),('mrC','más cruzado raro')):
    f=pd.Series(False,X.index)
    for _,e in EP:
        q=X[e.reindex(X.index)]; f[q[c].nlargest(int(q.act.sum())).index]=True
    fila(n,f,X); print(' '*34,'comunes con la activa',int((f&X.act).sum()),'· solo activa',tx(X[X.act&~f]),'· solo nueva',tx(X[f&~X.act]))
print('\nDentro de la activa:'); g=ang.reindex(X.index)
fila('  ángulo ≥45° (cruzado)',X.act&(g>=45),X); fila('  ángulo <45° (a lo largo)',X.act&(g<45),X); fila('  rV ≥ +3',N.act&(N.mrV>=3),N); fila('  rV < +3',N.act&(N.mrV<3),N)
for k,f,h,Z in(('ángulo',X.act&(g>=45),X.act&(g<45),X),('rareza',N.act&(N.mrV>=3),N.act&(N.mrV<3),N)):
    a,b=Z.um[f],Z.um[h]; print('  diferencia',k,f'{100*(a.mean()-b.mean()):+.1f} puntos, z {(a.mean()-b.mean())/np.sqrt(a.var()/len(a)+b.var()/len(b)):+.2f}')
y=N[(N.t>='2026-01-01')&(N.t<'2027-01-01')&N.act]; print('\n2026 natural, activa con GFS:',tx(y),f'{50*y.um.sum():+.0f} € a 50 €')
J=json.load(open('/home/user/ag_datos/ola3_props_tiempo/gfs_nfl.json')); print('GFS de otro agente:',type(J).__name__,len(J),str(list(J.items())[0] if isinstance(J,dict) else J[0])[:200])
