import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open('modelo.py').read())
T=lambda q,x=None:r(g(q,False) if x is None else x,q.dd)
A=u[u.P<=-1]; print('base',T(A),'cuota Menos media',A.qu_.fillna(1.87).mean().round(3),'sin cuota real',int(A.qu_.isna().sum()),'| solo cuota real',T(A[A.qu_.notna()]))
k=pc<=-1; C2=C[k&C.cu.notna().values]; print('cierre con cuota de cierre',r(pd.Series(np.where(C2.pts==C2.cl,0,np.where(C2.pts<C2.cl,C2.cu-1,-1.)),C2.index),C2.dd),'cuota',C2.cu.mean().round(3))
def loo(cols):
    Q=np.full(len(u),np.nan); M=X[:,cols]; L=np.diag([0]+[50]*(len(cols)-1))
    for y in(2024,2025,2026):
        k=(u.y!=y).values; Q[~k]=M[~k]@np.linalg.solve(M[k].T@M[k]+L,M[k].T@u.e[k])
    return Q
for n,c in(('solo línea',[0,1,2]),('solo tiempo',[0,3,4]),('sin viento',[0,1,2,3]),('sin rareza de línea',[0,1,3,4])):
    Q=loo(c); print(n,{y:T(u[(Q<=-1)&(u.y==y)]) for y in(2024,2025,2026)})
rg=np.random.default_rng(5); G=g(u,False).values; mes=u.f0.dt.strftime('%Y-%m'); idx=[v.index.values for _,v in u.groupby(mes)]; kk=(u.P<=-1).values; sm=[]
for _ in range(1000):
    p=np.zeros(len(u),bool)
    for i in idx: p[i]=kk[rg.permutation(i)]
    sm.append(G[p].mean())
print('azar media %.1f%% máximo %.1f%%'%(100*np.mean(sm),100*max(sm)))
print('línea +1,+2 acierta',[round(100*(A.pts<A.ap+j).sum()/(A.pts!=A.ap+j).sum(),1) for j in(0,1,2)]); d=g(A,False).groupby(A.dd).sum(); print('días',len(d),'verdes',int((d>0).sum()),'rojos',int((d<0).sum()),'| meses',{int(m):T(A[A.f0.dt.month==m]) for m in range(2,7)}); print('casas',{c:T(A[A.casa==c]) for c,n in A.casa.value_counts().items() if n>=30}); print('se mueve al cierre',(A.cl-A.ap).mean().round(2),'resultado−línea',(A.pts-A.ap).mean().round(2))
