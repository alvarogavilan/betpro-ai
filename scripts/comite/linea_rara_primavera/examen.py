import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open('../suma_primavera/examen.py').read())
c=D.y.map({y:D.to[D.y!=y].mean() for y in D.y.unique()}); D['F']=-0.1448-0.4397*(D.to-c)+0.5422*D['dt']/5+1.3194*D.dw.clip(-20,20)/10
Q=D[D.F<=-1]; print('partidos',len(D),'línea media',D.to.mean().round(2)); print('REGLA F ≤ −1 Menos',r(Q),'| 2021-23',r(Q[Q.y<=2023]),'| 2024-25',r(Q[Q.y>=2024]),'| media peor',r(Q,'peor')); print({int(y):r(v) for y,v in Q.groupby('y')}); print('control todo Menos',r(D),'| F ≥ 1 Más',r(D[D.F>=1],'uO'),'| corr',np.corrcoef(D.F,(D.gl+D.gv-D.to).clip(-12,12))[0,1].round(3))
