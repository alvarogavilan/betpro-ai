import pandas as pd,numpy as np,json
U=json.load(open('/home/user/betpro-ai/scripts/comite/ncaab_arbitros/coef.json'))['umbral']
R=pd.read_pickle('sal/noct.pkl'); R=R[R.pts>=70]; R['q']=R.qu.where(R.qu.between(1.5,2.5),1.909)
R['u']=np.where(R.pts<R.to,R.q-1,np.where(R.pts>R.to,-1,0)); R['u4']=np.where(R.pts<R.to+4.5,.57,-1)
def f(x): 
    g=x.groupby('d').u.agg(['sum','size']); m=x.u.mean(); e=g['sum']-m*g['size']; return f"n {len(x)} ROI {100*m:+.1f} z {m/(np.sqrt((e**2).sum())/len(x)):.2f} | ac+4 {100*(x.pts<x.to+4).mean():.1f}%"
print('umbral',U); print('control 2018-12+:',f(R[(R.d>='2018-12-16')&(R.pa<=U)]))
X=R[R.tm>=2021]; a=X.pa<=U; b=X.pb<=U
for n,m in (('estudio',a),('motor (sin nocturnos)',b),('solo estudio (se pierden)',a&~b),('solo motor (sobran)',b&~a)): print(n,f(X[m]))
Y=X[X.hh>=21.5]; a=Y.pa<=U;b=Y.pb<=U; print('nocturnos: estudio',f(Y[a]),'| motor',f(Y[b]),'| comunes',(a&b).sum())
print('por hora (estudio)'); 
for h,g in X[X.pa<=U].groupby(X.hh//1): print(int(h),f(g))
