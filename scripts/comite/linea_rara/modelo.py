import json,sys; sys.argv=['x']; from estudio import *
def enc(col):
    o=np.zeros(len(u))
    for _,q in u[u[col].notna()].groupby('campo'):
        f=q.f0.values; v=q[col].values
        for i in range(len(q)):
            w=v[(f<f[i])&(f>=f[i]-np.timedelta64(400,'D'))][-20:]; n=len(w); base=(w.sum()+8*12.8)/(n+8) if n else None; o[q.index[i]]=(v[i]-base)*n/(n+8) if n else 0
    return o
u['R']=enc('ap'); u['Rc']=enc('cl'); u['e']=(u.pts-u.ap).clip(-12,12); dv=u.dv.fillna(0).clip(-20,20)
X=np.c_[np.ones(len(u)),u.ap-12.8,u.R,u.x/5,dv/10]; fit=lambda k:np.linalg.solve(X[k].T@X[k]+np.diag([0,50,50,50,50]),X[k].T@u.e[k]); P=np.full(len(u),np.nan)
for y in(2024,2025,2026): P[(u.y==y)]=X[u.y==y]@fit((u.y!=y).values)
u['P']=P; b=fit(np.ones(len(u),bool)); print('fórmula',dict(zip(('a','linea','rareza_linea','temp/5','viento/10'),b.round(3)))); print('corr fuera de su año',{y:round(np.corrcoef(u.P[u.y==y],u.e[u.y==y])[0,1],3) for y in(2024,2025,2026)})
for c in(.5,1,1.5,2):
    for n,k,m in(('Menos',u.P<=-c,False),('Más',u.P>=c,True)):
        q=u[k]; x=g(q,m); na=~act[q.index]; print(f'|P| ≥ {c} {n}: total {r(x,q.dd)} |',{y:r(x[q.y==y],q.dd) for y in(2024,2025,2026)},'| sin lo activo',r(x[na],q.dd),'| media peor',r(g(q.assign(ap=q.ap+(.5 if m else -.5)),m),q.dd))
# a la línea de cierre: la fórmula se recalcula con ella
C=u[u.cl.notna()].copy(); XC=np.c_[np.ones(len(C)),C.cl-12.8,C.Rc,C.x/5,C.dv.fillna(0).clip(-20,20)/10]; pc=np.full(len(C),np.nan)
for y in(2024,2025,2026): k=(C.y==y).values; pc[k]=XC[k]@fit((u.y!=y).values)
C['ap']=C.cl
for c in(1,1.5): 
    q=C[pc<=-c]; print('CIERRE Menos P ≤',-c,r(g(q,False),q.dd),{y:r(g(q[q.y==y],False),q.dd) for y in(2024,2025,2026)})
q=u[(u.D>=1.5)]; print('INFORMATIVO D≥1,5 Menos',{y:r(g(q[q.y==y],False),q.dd) for y in(2024,2025,2026)}); q=u[(u.Dc>=1.5)].copy(); q['ap']=q.cl; print('  al cierre',{y:r(g(q[q.y==y],False),q.dd) for y in(2024,2025,2026)}); q=u[(u.D>=1.5)&u.cl.notna()]; print('  rareza',q.D.mean().round(2),'corrige al cierre',(q.cl-q.ap).mean().round(2),'resultado−línea',(q.pts-q.ap).mean().round(2))
json.dump(dict(formula=[round(float(v),4) for v in b],orden=['1','linea-12.8','rareza_linea','temp_rara/5','viento_raro_fuera/10']),open('formula.json','w'))
