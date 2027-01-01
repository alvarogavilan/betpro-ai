import pandas as pd,numpy as np
D=pd.read_pickle('/home/user/ag_datos/ola5/mesa/b.pkl'); D=D[D.nn>=5].reset_index(drop=True); Q=pd.read_pickle('/home/user/ag_datos/ola5/mesa/q.pkl')
Q['pat']=[''.join('1' if x>y else '0' for x,y in D.s[i][:j]) for i,j in zip(Q.i,Q.j)]
f=Q.pat.str[0]=='0'; Q['pt']=np.where(f,Q.pat.str.translate(str.maketrans('01','10')),Q.pat); Q['w1']=np.where(f,1-Q.w,Q.w); Q['p1']=np.where(f,1-Q.pn,Q.pn)
z=lambda q:(q.w1-q.p1).sum()/np.sqrt((q.p1*(1-q.p1)).sum())
print('patrón desde el ganador del set 1 (1=lo gana él): prob. de ganar el siguiente')
for p,q in Q.groupby('pt'): print(f'{p:5s} n {len(q):6d} real {q.w1.mean():.3f} modelo {q.p1.mean():.3f} z {z(q):+.1f} | épocas',' '.join(f'{z(q[q.ep==e]):+.1f}' for e in (0,1,2)),'| ligas',' '.join(f'{l[:6]} {100*(g.w1.mean()-g.p1.mean()):+.1f}' for l,g in q.groupby('lig')))
