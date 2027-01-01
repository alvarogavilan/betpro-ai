import sys; sys.path.insert(0,'/home/user/ag_datos/ola4/estudios/progs')
from comun import *; from estadios import L
T=pd.read_pickle(D+'futbol-tiempo/T.pkl'); T=T[T.gl.notna()]; c=[x for x in T.columns if x in('AvgCH','AvgCD','AvgCA','BbAvH','BbAvD','BbAvA','AvgH','AvgD','AvgA')]; print(c); R=[]
for d,e,f in L:
    g=T[(T['div']==d)&(T.local==e)].sort_values('fecha'); f=pd.Timestamp(f); a=g[g.fecha<f]; b=g[g.fecha>=f].head(10)
    if len(a)<10 or not len(b): print('fuera',d,e,len(a),len(b)); continue
    R.append(b.assign(ev=f'{d} {e}'))
X=pd.concat(R)
def col(k):
    r=pd.Series(np.nan,X.index)
    for p in('AvgC','BbAv','Avg'):
        if p+k in X: r=r.fillna(X[p+k])
    return r
h,d,a=col('H'),col('D'),col('A'); X['ep']=epoca(X.fecha.dt.year,2015,2018); X['d']=X.fecha.dt.date; g=X.gv-X.gl; print('estadios',X.ev.nunique(),'partidos',len(X),'con cuota',a.notna().sum())
prueba('5c estadio nuevo: gana visitante',X.assign(r=np.where(a.isna(),np.nan,np.where(g>0,a-1,-1))),0)
dc=1/(1/d+1/a); prueba('5d estadio nuevo: empate o visitante',X.assign(r=np.where(dc.isna(),np.nan,np.where(g>=0,dc-1,-1))),0)
v=X[X.ep<2]; ph=(1/h)/(1/h+1/d+1/a); print('victorias locales reales − esperadas (ENTRENO+ELEGIR)',round(((X.gl>X.gv)-ph)[X.ep<2].mean(),4),'n',len(v))
