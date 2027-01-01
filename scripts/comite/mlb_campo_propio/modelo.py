import sys,numpy as np,pandas as pd; D='/home/user/ag_datos/'
src=open('/home/user/betpro-ai/scripts/comite/temperatura_rara/ronda3.py').read().split("for n,k,mas in(")[0]; sys.argv=['x',D+'verano/mlb_ap.pkl.todos',D+'gefs',D+'trara']
import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(src)
A=A.reset_index(drop=True); A['un']=A.groupby('per',group_keys=False).apply(lambda G:raro(G,'u')); A['vn']=A.groupby('per',group_keys=False).apply(lambda G:raro(G,'v')); A=A[A.un.notna()&A.ap.notna()&A.runs.notna()].reset_index(drop=True)
dc=next(c for c in('dia','fecha','d','date') if c in A.columns) if any(c in A.columns for c in('dia','fecha','d','date')) else None; A['dd']=A[dc].astype(str) if dc else pd.to_datetime(A.t).dt.strftime('%Y-%m-%d'); A['e']=(A.runs-A.ap).clip(-12,12)
V=sorted(A.venue.unique()); iv=A.venue.map({v:i for i,v in enumerate(V)}).values; G=np.c_[np.ones(len(A)),A.dw/5,A.dt/10,A.dw*A.dt/50]; n=len(V); Z=np.zeros((len(A),3*n)); r_=np.arange(len(A)); Z[r_,iv]=A.un/5; Z[r_,n+iv]=A.vn/5; Z[r_,2*n+iv]=A['dt']/10; X=np.c_[G,Z]
def ajusta(L):
    p=np.full(len(A),np.nan); hi=p.copy(); lo=p.copy()
    for y in sorted(A.temp.unique()):
        tr=(A.temp<y).values; te=(A.temp==y).values
        if A.temp[tr].nunique()<3: continue
        R=np.diag([0,50,50,50]+[L]*(3*n)); b=np.linalg.solve(X[tr].T@X[tr]+R,X[tr].T@A.e[tr]); q=X[tr]@b; p[te]=X[te]@b; hi[te]=np.quantile(q,.95); lo[te]=np.quantile(q,.05)
    return p,hi,lo
def r(d,mas):
    if len(d)<10: return f'n {len(d)}'
    u=pd.Series(ga(d,d.ap,mas),d.index); m=u.mean(); s=(u-m).groupby(d.dd).sum(); return f'n {len(d):4d} ROI {100*m:+5.1f}% z {m*len(d)/np.sqrt((s**2).sum()):+.2f}'
def j(d,a,b): u=pd.concat([pd.Series(ga(d[a],d.ap[a],1),d.index[a]),pd.Series(ga(d[b],d.ap[b],0),d.index[b])]); m=u.mean(); s=(u-m).groupby(d.dd[u.index]).sum(); return m,m*len(u)/np.sqrt((s**2).sum()),len(u)
E_=A.temp.between(2014,2017).values; C_=(A.temp>=2018).values; act=((A['dt']>=14.1)|(A.I>=29.7)).values; print('partidos',len(A),'campos',n,A.groupby('temp').size().to_dict()); best=None
for L in(4000,1000,250):
    p,hi,lo=ajusta(L); a,b=p>=hi,p<=lo; k=E_; o=j(A[k],a[k],b[k]); print(f'L {L}: ELEGIR conjunto {100*o[0]:+.1f}% z {o[1]:.2f} n {o[2]} | Más {r(A[a&k],1)} | Menos {r(A[b&k],0)} | corr {np.corrcoef(p[k],A.e[k])[0,1]:.3f}'); best=max(best or (-9,),(o[0],o[1],L))
k=E_; print('índice actual en ELEGIR: Más',r(A[(A.I>=29.7).values&k],1),'| Menos',r(A[(A.I<=-29.7).values&k],0),'corr',np.corrcoef(A.I[k],A.e[k])[0,1].round(3)); print('elegido',best)
if best[0]>0 and best[1]>1:
    p,hi,lo=ajusta(best[2]); a,b=p>=hi,p<=lo; k=C_; print('CIEGO Más',r(A[a&k],1),'| sin lo activo',r(A[a&k&~act],1),'| Menos',r(A[b&k],0),'| corr',np.corrcoef(p[k],A.e[k])[0,1].round(3)); print('índice actual en CIEGO: Más',r(A[(A.I>=29.7).values&k],1),'| Menos',r(A[(A.I<=-29.7).values&k],0),'corr',np.corrcoef(A.I[k],A.e[k])[0,1].round(3)); print({int(y):(r(A[a&(A.temp==y).values],1),r(A[b&(A.temp==y).values],0)) for y in sorted(A.temp[k].unique())})
