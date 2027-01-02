import sys; sys.argv=['x','2021,2022,2023,2024,2025']
exec(open('m1_a3_tumba.py').read().split("if __name__")[0])
A=rareza(G); ys=[y for y in range(2014,2027) if y!=2020]; q,lo,hi=pred(A,ys); S=A[q<=lo]; M=A[q>=hi]; Q=S[S.temp.between(2021,2025)]
print('T9 con Bet365 2021-25 Menos',r(g(Q),Q),{int(y):r(g(x),x) for y,x in Q.groupby('temp')},'\n  media peor',r(g(Q,e=-.5),Q),'| cierre',r(g(Q,'ci','cu'),Q),'| 2021-26',r(g(S[S.temp>2020]),S[S.temp>2020]),'media peor 21-26',r(g(S[S.temp>2020],e=-.5),S[S.temp>2020]),'\n  total 2014-26',r(g(S),S),'media peor',r(g(S,e=-.5),S),'cierre',r(g(S,'ci','cu'),S))
m=M[M.temp>2020]; print('  lado Más 2021-26',r(g(m,mas=1,q='qo'),m),{int(y):r(g(x,mas=1,q='qo'),x) for y,x in m.groupby('temp')},'media peor',r(g(m,mas=1,q='qo',e=-.5),m),'cierre (cuota 1,89)',r(g(m.assign(z=1.89),'ci','z',mas=1),m),'| total 2014-26',r(g(M,mas=1,q='qo'),M))
act=(S['dt']<-99); k=S.temp>2020; db=g(S[k]).groupby(S[k].d).sum().nlargest(5).index; vb=g(S[k]).groupby(S[k].venue).sum().nlargest(3).index; z=S[k&~S.d.isin(db)&~S.venue.isin(vb)]; print('T6 2021-26 sin 5 días ni 3 campos',r(g(z),z))
# T4: normales solo de años anteriores dentro del GFS
B=G.copy()
def ant(B):
    for c,o in(('fu','dw'),('T','dt'),('u','un'),('v','vn')):
        s=B.groupby(['per','venue','mes','temp'])[c].agg(['sum','count']).reset_index(); d={}
        for (pe,ve,me),x in s.groupby(['per','venue','mes']):
            x=x.sort_values('temp'); cs,cn=x['sum'].cumsum()-x['sum'],x['count'].cumsum()-x['count']
            for y,a,b in zip(x.temp,cs,cn): d[pe,ve,me,y]=a/b if b>=15 else np.nan
        f=np.array([d[a] for a in zip(B.per,B.venue,B.mes,B.temp)]); B[o+'_']=B[c]-f
    return B
B=rareza(ant(B)); q3,l3,_=pred(B,ys); C=B.copy(); ok=C.dw_.notna()&C.dt_.notna()
for o in('dw','dt','un','vn'): C[o]=C[o+'_']
C=C[ok].reset_index(drop=True); q3,l3,_=pred(C,[y for y in ys]); x=C[q3<=l3]; n=x[x.temp.isin([2022,2023])]; n2=x[x.temp>2020]; print('T4 normales de años anteriores: 2022-23',r(g(n),n),'| 2021-26',r(g(n2),n2),'| total',r(g(x),x))
# T5 azar
rng=np.random.default_rng(7); real=[g(S[S.temp.isin([2022,2023])]).mean(),g(S[S.temp>2020]).mean()]; L=[]; idx=[v for v in A.groupby(['venue','mes','temp']).indices.values()]; W=['dw','dt','un','vn']
import time; t0=time.time()
base=A[W].values.copy(); D2=A.copy()
while len(L)<200 and time.time()-t0<75:
    z=base.copy()
    for v in idx: z[v]=base[rng.permutation(v)]
    D2[W]=z; a,b,_=pred(D2,[2021,2022,2023,2024,2025,2026]); s=D2[a<=b]; L.append((g(s[s.temp.isin([2022,2023])]).mean(),g(s).mean()))
L=np.array(L); print('T5 azar',len(L),'media',L.mean(0).round(3),'lo iguala %',[(100*(L[:,i]>=real[i]).mean()).round(1) for i in(0,1)])
