"""Congela A3 para 2027: entrenado con 2011-26 (sin 2020), apertura de Bet365 en 2021-25, resto ESPN/SBR. Salida: a3_2027.json"""
import sys; sys.argv=['x','2021,2022,2023,2024,2025']
exec(open('m1_a3_tumba.py').read().split("if __name__")[0])
A=rareza(G); vs=sorted(A.venue.unique()); iv=A.venue.map({v:i for i,v in enumerate(vs)}).values; n=len(vs); X=np.zeros((len(A),4+3*n)); r0=np.arange(len(A)); X[:,0]=1; X[:,1]=A.dw/5; X[:,2]=A['dt']/10; X[:,3]=A.dw*A['dt']/50; X[r0,4+iv]=A.un/5; X[r0,4+n+iv]=A.vn/5; X[r0,4+2*n+iv]=A['dt']/10; e=(A.runs-A.ap).clip(-12,12).values
b=np.linalg.solve(X.T@X+np.diag([0,50,50,50]+[1000]*(3*n)),X.T@e); q=X@b; M=A[A.per]; C={}
for i,v in enumerate(vs):
    m=M[M.venue==v]
    if m.temp.max()<2025 if len(m) else True: continue
    nor={int(k):[round(x.T_,2),round(x.u,2),round(x.v,2),int(x.n)] for k,x in m.rename(columns={'T':'T_'}).groupby('mes').agg(T_=('T_','mean'),u=('u','mean'),v=('v','mean'),n=('u','size')).iterrows() if x.n>=15}
    C[str(v)]=dict(nombre=m.v_nombre.iloc[-1],lat=float(m.v_lat.iloc[-1]),lon=float(m.v_lon.iloc[-1]),orientacion=float(m.v_azimut.iloc[-1]),coef_u=round(b[4+i],5),coef_v=round(b[4+n+i],5),coef_t=round(b[4+2*n+i],5),normal_mes_TempF_u_v=nor)
json.dump(dict(regla='MLB campo propio: previsión = fijo + a*dw/5 + b*dt/10 + c*dw*dt/50 + coef_u*(u-nu)/5 + coef_v*(v-nv)/5 + coef_t*dt/10 ; GFS 12 UTC de la víspera; u,v en mph, T en F; dw = (u-nu)*sen(orientacion)+(v-nv)*cos(orientacion). <= corte_menos -> Menos a la apertura; >= corte_mas -> Más (solo papel)',comunes=[round(x,5) for x in b[:4]],corte_menos=round(float(np.quantile(q,.05)),4),corte_mas=round(float(np.quantile(q,.95)),4),entrenado='2011-19, 2021-26',examen='papel 2027; primer examen 30/06/2027 con n>=60: ROI>=5 %, z por día>=1 y media carrera peor>0; segundo y último al acabar la temporada con n>=90, z>=1,65',campos=C),open('../a3_2027.json','w'),ensure_ascii=False,indent=1); print(len(A),n,len(C),b[:4].round(3),np.quantile(q,[.05,.95]).round(3)); print([ (c['nombre'],len(c['normal_mes_TempF_u_v'])) for c in C.values()])
q2,lo,_=pred(A,[y for y in range(2014,2027) if y!=2020]); S=A[q2<=lo]; print('por temporada y mes (apuestas/año)',S[S.temp>2020].groupby('mes').size().div(6).round(0).to_dict())
S2=S[S.temp>2020]; print('lo que ya avisa algo activo: calor/vuelo son Más, no se pisan'); k=S2.temp>0
# escalera
for d in(0,1,2): u=g(S2,e=d); print('línea +',d,'acierta',round(100*(S2.runs<S2.ap+d).sum()/((S2.runs!=S2.ap+d).sum()),1),'todos',round(100*(A.runs<A.ap+d)[A.temp>2020].sum()/((A.runs!=A.ap+d)[A.temp>2020].sum()),1))
