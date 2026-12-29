"""Uso: tumbar.py <mlb_ap.pkl.todos>"""
import sys,io,contextlib,pathlib,numpy as np,pandas as pd
with contextlib.redirect_stdout(io.StringIO()): exec(open(pathlib.Path(__file__).with_name('estudio.py')).read())
y=(X.runs-X.ap).clip(-12,12); f3=lambda s,u:[fm(inf(u[s&(X.f==f)])) for f in(1,2,3)]
def mod(cols,q=.1):
    c=cols+['c']; T=X.f==1; w=np.linalg.solve(Z[T][c].T@Z[T][c]+50*np.eye(len(c)),Z[T][c].T@y[T]); s=pd.Series(Z[c].values@w,index=X.index); return s<=s[T].quantile(q),s
M,S=mod(F); z=X[M]; print('PRINCIPAL',f3(M,X.uu)); m3=M&(X.f==3)
def dia(s,u): h=pd.DataFrame(dict(f=X.d[s],u=u[s])).groupby('f').u.agg(['sum','count']); r=h['sum'].sum()/h['count'].sum(); return round(r/(np.sqrt(((h['sum']-r*h['count'])**2).sum())/h['count'].sum()),2)
print('b) z por días',[dia(M&(X.f==f),X.uu) for f in(1,2,3)])
u5=pd.Series(np.where(X.runs<X.ap-.5,X.qn-1,np.where(X.runs>X.ap-.5,-1.,0)),index=X.index); uc=pd.Series(np.where(X.runs<X.ci,X.c_menos.fillna(1.9)-1,np.where(X.runs>X.ci,-1.,0)),index=X.index); uc[X.ci.isna()]=np.nan
print('a) sin aperturas raras',f3(M&(X.mv.abs()<2),X.uu),'| movimiento medio',X[M].groupby('f').mv.mean().round(2).to_dict(),'normal',X.groupby('f').mv.mean().round(2).to_dict(),'raras',X[M].groupby('f').mv.apply(lambda v:round((v.abs()>=2).mean(),3)).to_dict())
print('c) media carrera peor',f3(M,u5)); print('   al CIERRE',f3(M&uc.notna(),uc),'| siempre Menos al cierre',f3(uc.notna(),uc)); print('   al cierre si la línea NO se ha movido',f3(M&uc.notna()&(X.mv==0),uc),'| si ya bajó',f3(M&uc.notna()&(X.mv<0),uc),'| si subió',f3(M&uc.notna()&(X.mv>0),uc))
for n,c in (('sin r1',[k for k in F if k!='r1']),('sin r2',[k for k in F if k!='r2']),('sin r1 r2',[k for k in F if k not in('r1','r2')]),('sin r6',[k for k in F if k!='r6']),('solo r1 r2',['r1','r2']),('r1 r2 r6',['r1','r2','r6']),('r1 r2 r6 r8',['r1','r2','r6','r8'])): print('e)',n,f3(mod(c)[0],X.uu))
print('f) años',{int(k):fm(inf(w)) for k,w in X[M].groupby('temp').uu}); print('meses ciego',{k:fm(inf(w)) for k,w in X[m3].groupby(X.dia.dt.month).uu}); print('apertura',{k:fm(inf(w)) for k,w in X[m3].groupby('ap').uu if len(w)>25})
print('segundo día o más de la serie',f3(M&X.r1.notna(),X.uu),'| primero',f3(M&X.r1.isna(),X.uu)); print('campos distintos',X[m3].venue.nunique(),'mayor',X[m3].venue.value_counts(normalize=True).head(4).round(3).to_dict())
print('aciertos ciego y pasado con +1 y +2 carreras',[[round(100*(X.runs[M&(X.f==f)]<X.ap[M&(X.f==f)]+k).sum()/(X.runs[M&(X.f==f)]!=X.ap[M&(X.f==f)]+k).sum(),1) for k in(0,1,2)] for f in(1,2,3)])
print('fuente',X[m3].fuente.value_counts().to_dict(),X[m3].espn_prov.value_counts().to_dict()); print(X[X.temp==2026][['kto','kao','kau','kcl']].describe().round(3).to_string())
print('puntuación en ciego por decil',[fm(inf(w)) for _,w in X[X.f==3].groupby(pd.qcut(S[X.f==3],10,labels=False)).uu])
