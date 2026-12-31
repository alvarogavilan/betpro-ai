"""Extensión descriptiva (sin cuotas): puntos totales en la meseta con efectos fijos por equipo-época y competición-año. Uso: d_rugby_puntos.py <carpeta>"""
import sys; sys.argv=sys.argv[:2]; exec(open(__file__.replace('_puntos','')).read().split("if __name__")[0])
X['a_']=X.t.str[:4].astype(int); X['ep']=X.a_//3; from scipy.sparse import csr_matrix; from scipy.sparse.linalg import lsqr
def fe(Z,ds,yc='tot'):
    Z=Z.reset_index(drop=True); cols=[]; n=len(Z); rows=np.arange(n); eq,_=pd.factorize(pd.concat([Z.h+'_'+Z.ep.astype(str),Z.a+'_'+Z.ep.astype(str)])); la,_=pd.factorize(Z.l+'_'+Z.a_.astype(str)); k=eq.max()+1; m=la.max()+1
    M=np.zeros((n,k+m+len(ds)),np.float32); M[rows,eq[:n]]+=1; M[rows,eq[n:]]+=1; M[rows,k+la]=1
    for j,d in enumerate(ds): M[:,k+m+j]=Z[d]*1.
    # residualizar por mínimos cuadrados con pequeña cresta
    A=M[:,:k+m]; G=A.T@A+np.eye(k+m)*.5; B=M[:,k+m:]; y=Z[yc].values-Z[yc].mean(); P=lambda v:v-A@np.linalg.solve(G,A.T@v); Br,yr=P(B),P(y); b=np.linalg.solve(Br.T@Br,Br.T@yr); r=yr-Br@b; V=np.linalg.inv(Br.T@Br); se=np.sqrt(np.diag(V@((Br*r[:,None]).T@(Br*r[:,None]))@V)); return ' · '.join(f'{d} {v:+.1f} (z {v/s:+.1f}, n {int(Z[d].sum())})' for d,v,s in zip(ds,b,se))
X['me_ext']=X.me&X.ext; X['me_sa']=X.me&~X.ext; X['co_ext']=X.co&X.ext; X['co_sa']=X.co&~X.ext
print('Puntos totales, a igualdad de equipos, época, competición y año:',fe(X,['me_ext','me_sa','co_ext','co_sa']))
for p,q in((2008,2014),(2014,2020),(2020,2027)): print(p,q-1,fe(X[X.a_.between(p,q-1)],['me_ext','me_sa','co_ext','co_sa']))
print('ventaja de campo:',fe(X,['me_ext','me_sa','co_ext','co_sa'],'gd'))
for c in('Johannesburg','Pretoria','Bloemfontein','Durban','Cape Town'): z=X[(X.c==c)&(X.a_>=2022)]; print(c,'2022-26 media de puntos',round(z.tot.mean(),1),'n',len(z),'| resto URC',round(X[(X.l=='270557')&(X.a_>=2022)&~X.c.isin(ME|CO)].tot.mean(),1))
