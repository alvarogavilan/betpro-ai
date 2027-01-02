# Comprobaciones añadidas DESPUÉS de ver resultados (informan, no deciden)
import sys,os,pickle,json; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from base import S; from comun import *
N=pd.read_pickle(S+'neutral.pkl'); N['i']=N.id.astype(int); N=N.set_index('i'); R=[]
for ev,i,k,ret,t,L,q,Y,_ in pickle.load(open(S+'f_mt.pkl','rb')):
    if k!=0 or i not in N.index: continue
    n=N.loc[i]; ok=~np.isnan(q).any(1)&(q[:,1]-q[:,0]<=12)&(q[:,1]<100)&(q[:,0]>0); o=np.argsort(L[ok]); L=L[ok][o]; no=1-q[ok][o,0]/100
    if len(L)<2: continue
    a={'id':i,'m':n.m,'dia':n.dia,'pts':n.pts,'to':n.to}
    for e in(0,2,4): x=n.to+e; c=np.interp(x,L,no) if L[0]<=x<=L[-1] else np.nan; a[f'c{e}']=c+.07*c*(1-c)
    R.append(a)
K=pd.DataFrame(R).drop_duplicates('id'); print('neutrales con precio de Kalshi un minuto antes de empezar',len(K),'| de la regla',(K.m<=-3.19).sum())
for g,x in (('todos',K),('regla',K[K.m<=-3.19])):
    for e in(0,2,4): y=x[x[f'c{e}'].notna()]; print(g,f'+{e} cuota media {1/y[f"c{e}"].mean():.3f}',m(y.pts<y.to+e,y.pts!=y.to+e,1/y[f'c{e}']),f'llega a la mínima {dict(zip((0,2,4),(1.87,1.72,1.60)))[e]} en {100*(1/y[f"c{e}"]>=dict(zip((0,2,4),(1.87,1.72,1.60)))[e]).mean():.0f}%')
B=pd.read_pickle(S+'casas.pkl'); print('control casas, todos los descansos, acierto del Más a ciegas:',{(a,k):round(100*((g.z>-k).sum()/(g.z!=-k).sum()),1) for a,g in B.groupby('muestra') for k in(0,2,4)})
P=N[(N.m<=-3.19)].sort_values(['dia','utc'])
def rr(x,k,c): return racha(pago(x.pts<x.to+k,x.pts!=x.to+k,c))
for n_,x in(('conjunto',P),('antigua',P[P.f==1]),('reciente',P[P.f==2])): a=rr(x,4,1.58); print('peor racha frente a +4:',n_,f'+0 {rr(x,0,1.87)/a-1:+.0%} · +2 {rr(x,2,1.72)/a-1:+.0%}')
