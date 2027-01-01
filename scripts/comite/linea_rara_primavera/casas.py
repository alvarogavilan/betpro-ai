import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open('examen.py').read())
z=D.gl+D.gv
for c0,q in D.groupby(['y','casa']):
    if len(q)>=40: print(c0,len(q),'línea',q.to.quantile([.01,.5,.99]).tolist(),'desv',round(q.to.std(),2),'corr con carreras',round(np.corrcoef(q.to,z[q.index])[0,1],2),'margen',round((1/q.qo+1/q.qu).mean(),3),'| regla',r(q[q.F<=-1]))
for n,q in Q.groupby('casa'): print(n,r(q))
print('línea extrema fuera (centro ±3)',r(Q[(Q.to-c.loc[Q.index]).abs()<=3]),'| completos 9 entradas',r(Q[Q.comp]),'| de día',r(Q[Q.t.dt.hour<22]),'noche',r(Q[Q.t.dt.hour>=22]))
# el mes: la cuenta por semanas
print({k:r(v) for k,v in Q.groupby(((Q.d-50)//10))}); print('sedes',Q.groupby('sn').size().sort_values().tail(20).to_dict()); print('apuestas al año',Q.groupby('y').size().to_dict())
