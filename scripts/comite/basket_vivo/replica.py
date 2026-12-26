"""Repetición independiente de A2 (26/12): modelo propio de 5 variables ajustado ≤ 2014-15 y precio de Kalshi releído. Uso: python3 replica.py <datos> <fotos.pkl> <ncaab.pkl>"""
import pandas as pd,numpy as np,pickle,sys,os
A=sys.argv[1].rstrip('/')+'/'; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
B=pd.read_pickle(A+'d2h.pkl'); X=pickle.load(open(A+'ext.pkl','rb')); T,bajo,alto=X['t'],X['bajo'],X['alto']; print('cortes trío',bajo,alto,'cols',list(T.columns)); B=B.merge(T,on='id',how='left')
B['su']=B.Ts3+B.Ts2+B.TsL; F=['rit','su','p1','l2','to']; e=B[B.temp<2015].dropna(subset=F+['z']); 
b=np.linalg.lstsq(np.c_[np.ones(len(e)),e[F]],e.z.clip(-30,30),rcond=None)[0]; print('mi modelo (5 variables, ≤2014-15)',b.round(3)); f=lambda d:np.c_[np.ones(len(d)),d[F]]@b
B['mi']=f(B); c=np.nanquantile(B.mi[B.temp<2015],.8)
def r(z,q=1.909):
    z=np.asarray(z,float); u=np.where(z>0,q-1,np.where(z<0,-1,0)); return f'n {len(u):4d} acierta {100*(z>0).sum()/max(1,(z!=0).sum()):.1f}% ROI {100*u.mean():+.1f}% z {u.mean()/(u.std()/len(u)**.5):+.2f}'
fs=[('entreno',B.temp<2015),('elegir',B.temp.between(2015,2017)),('ciego 2018-21',B.temp>=2018)]
for n,k in fs:
    print(n,'| trío alto+mío',r(B.z[k&(B.trio>=alto)&(B.mi>=c)]),'| solo mío',r(B.z[k&(B.mi>=c)]),'| solo trío',r(B.z[k&(B.trio>=alto)]),'| trío bajo+mío bajo → Menos',r(-B.z[k&(B.trio<=bajo)&(B.mi<=np.nanquantile(B.mi[B.temp<2015],.2))]))
# interacción continua en ciego: z ~ mi + trio
k=(B.temp>=2018)&B.trio.notna()&B.mi.notna(); M=np.c_[np.ones(k.sum()),B.mi[k],B.trio[k]]; y=B.z[k].values; co,res,_,_=np.linalg.lstsq(M,y,rcond=None); s=np.sqrt(((y-M@co)**2).sum()/(len(y)-3)*np.diag(np.linalg.inv(M.T@M))); print('ciego: puntos−línea = %.2f + %.2f(±%.2f)·modelo + %.2f(±%.2f)·trío'%(co[0],co[1],s[1],co[2],s[2]))
# Kalshi, precio real
from comun2h import *; import comun2h as C
N=pd.read_pickle(sys.argv[3]); N['id']=N.id.astype(int); C.DESDE=2024; U=variables(carga(A+'t2'),N[['id','to','sp']].dropna().drop_duplicates('id')).set_index('id'); FO=sys.argv[2]
R=[]; FOT=pickle.load(open(FO,'rb')); print('fotos',len(FOT),sorted({x[2] for x in FOT})[:9],sorted({x[3] for x in FOT})[:9]); H=pd.read_pickle(A+'h_m.pkl').drop_duplicates('id').set_index('id')
for x in FOT:
    ev,i,kk,ret,t,L,q,Y,_=x
    if kk!=20 or ret not in(60,180,300,600) or i not in U.index: continue
    u=U.loc[i]; m=q.mean(1); ok=~np.isnan(m)&(q[:,1]-q[:,0]<=6)&(q[:,1]<99)&(q[:,0]>1)
    if ok.sum()<1 or not u.val: continue
    L,q,Y,m=L[ok],q[ok],Y[ok],m[ok]; j=np.argmin(abs(m-50))
    if abs(m[j]-50)>15: continue
    ml=L[j]+(m[j]-50)/3.4; p=q[j,1]/100; R.append((i,ret,ml-u.Tpts,L[j],p,Y[j],u.rit,u.Ts3+u.Ts2+u.TsL,u.Tpts,u.to,str(u.fecha)[:10],H.ph.get(i,np.nan)+H.pa.get(i,np.nan)))
K=pd.DataFrame(R,columns=['id','ret','l2','L','p','g','rit','su','p1','to','f','fin']).merge(T,on='id',how='left'); K['mi']=f(K); K['u']=K.g/(K.p+.07*K.p*(1-K.p))-1
print('coherencia: resultado del mercado = marcador final > línea',np.mean((K.fin>K.L)==(K.g==1)).round(4))
def e2(u): return f'n {len(u):4d} acierta {100*(u>0).mean():.1f}% ROI {100*u.mean():+.1f}% z {u.mean()/(u.std()/len(u)**.5):+.2f}'
for ret in(60,180,300,600):
    k=K.ret==ret; a=k&(K.trio>=alto)&(K.mi>=c); print(f'Kalshi {ret}s | trío+mío',e2(K.u[a]),'| solo mío',e2(K.u[k&(K.mi>=c)]),'| solo trío',e2(K.u[k&(K.trio>=alto)]),'| todo',e2(K.u[k]))
a=(K.ret==60)&(K.trio>=alto)&(K.mi>=c); print('por mes',{m:(len(g),round(100*g.u.mean())) for m,g in K[a].groupby(K.f.str[:7])}); d=K[a]; print('contra la línea media a 1,83:',r(d.fin-d.p1-d.l2,1.83),' 1 punto peor',r(d.fin-d.p1-d.l2-1,1.83))
k=(K.ret==60)&K.trio.notna()&K.mi.notna()&K.fin.notna(); M=np.c_[np.ones(k.sum()),K.mi[k],K.trio[k]]; y=(K.fin-K.p1-K.l2)[k].values; co=np.linalg.lstsq(M,y,rcond=None)[0]; s=np.sqrt(((y-M@co)**2).sum()/(len(y)-3)*np.diag(np.linalg.inv(M.T@M))); print('Kalshi: puntos−línea = %.2f + %.2f(±%.2f)·modelo + %.2f(±%.2f)·trío  n %d'%(co[0],co[1],s[1],co[2],s[2],k.sum()))
