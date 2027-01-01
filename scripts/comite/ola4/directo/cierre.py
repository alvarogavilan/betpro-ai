exec(open('ronda3.py').read().split("def pend")[0])
A['ig']=A.amar<=10
for n,g in A.groupby('muestra'): print(n,'deja',tx(est(g.u[g.ig],g.fecha[g.ig])),'quita',tx(est(g.u[~g.ig],g.fecha[~g.ig])),'| medio punto peor deja',tx(est(paga(g.z[g.ig]-.5),g.fecha[g.ig])),'quita',tx(est(paga(g.z[~g.ig]-.5),g.fecha[~g.ig])))
g=A[A.muestra!='4 Kalshi']; y=pd.to_datetime(g.fecha); y=(y-pd.Timedelta(days=200)).dt.year; print('por temporada (casas), ROI ≤10 / >10:',{int(t):(round(100*x.u[x.ig].mean()),round(100*x.u[~x.ig].mean())) for t,x in g.groupby(y)})
r=np.random.default_rng(1); real=A.u[A.ig].mean()-A.u[~A.ig].mean(); mm=pd.to_datetime(A.fecha).dt.strftime('%Y-%m').values; c=0
for _ in range(1000):
    k=pd.Series(r.random(len(A))); o=np.lexsort((k,mm)); ig=np.empty(len(A),bool); ig[np.argsort(mm,kind='stable')]=A.ig.values[o]; c+=(A.u.values[ig].mean()-A.u.values[~ig].mean())>=real
print('barajando la diferencia dentro del mes, igualan',c/1000)
