"""T1: cálculo propio, sin exec del estudio. Mismo diseño: [1, dw/5, dt/10, dw·dt/50] + por campo [un/5, vn/5, dt/10]; freno 50 común y 1000 por campo; corte = 5 % más bajo de lo ajustado en entrenamiento."""
import json,sys,numpy as np,pandas as pd
D='/home/user/ag_datos/'; B365Y=[int(x) for x in (sys.argv[1] if len(sys.argv)>1 else '2022,2023').split(',')]
G=pd.read_pickle(D+'verano/mlb_ap.pkl.todos').reset_index(drop=True); p=pd.read_pickle('../sbr_mlb/prin.pkl').set_index('pk'); k=G.temp.isin(B365Y)
for a,b in(('ap','ap'),('ci','ci'),('qo','ao'),('qu','au')): G.loc[k,a]=G.pk[k].map(p[b])
G['cu']=np.where(k,G.pk.map(p.cu),G.c_menos); G=G[(G.tipo=='R')&G.ab.fillna(False).astype(bool)&(G.sched_ent!=7)&G.v_azimut.notna()&G.runs.notna()&G.ap.between(5,16)&(G.temp>2010)&(G.temp!=2020)]
T0={x.split('|')[0]:v[0] for x,v in json.load(open(D+'gefs/mlb1.json')).items()}; W0={x.split('|')[0]:v for x,v in json.load(open(D+'trara/mlb_uv.json')).items()}; W1={**json.load(open(D+'trara/mlb_n.json')),**json.load(open('../gfs_2223.json'))}
def w(i,y):
    i=str(i)
    if y<2020: return [T0.get(i,np.nan),*(W0.get(i) or [np.nan]*2)]
    v=W1.get(i); return [v[0]*1.8+32,v[1],v[2]] if v else [np.nan]*3
G[['T','u','v']]=[w(i,y) for i,y in zip(G.pk,G.temp)]; G=G.dropna(subset=['T','u','v']).copy(); G['per']=G.temp>2020; G['mes']=pd.to_datetime(G.fecha).dt.month; az=np.radians(G.v_azimut.astype(float)); G['fu']=G.u*np.sin(az)+G.v*np.cos(az); G['d']=G.fecha.astype(str)
def rareza(G):
    for c,o in(('fu','dw'),('T','dt'),('u','un'),('v','vn')):
        s=G.groupby(['per','venue','mes'])[c].transform('sum')-G.groupby(['per','venue','mes','temp'])[c].transform('sum'); n=G.groupby(['per','venue','mes'])[c].transform('count')-G.groupby(['per','venue','mes','temp'])[c].transform('count'); G[o]=(G[c]-s/n).where(n>=15)
    return G[G.dw.notna()].reset_index(drop=True)
def pred(G,ys,quita=(),tope=None):
    vs=sorted(G.venue.unique()); iv=G.venue.map({v:i for i,v in enumerate(vs)}).values; n=len(vs); X=np.zeros((len(G),4+3*n)); r=np.arange(len(G)); X[:,0]=1; X[:,1]=G.dw/5; X[:,2]=G['dt']/10; X[:,3]=G.dw*G['dt']/50; X[r,4+iv]=G.un/5; X[r,4+n+iv]=G.vn/5; X[r,4+2*n+iv]=G['dt']/10; e=(G.runs-G.ap).clip(-12,12).values; q=np.full(len(G),np.nan); lo=q.copy(); hi=q.copy()
    for y in ys:
        t=(G.temp<(tope or y)).values&~G.temp.isin(quita).values; b=np.linalg.solve(X[t].T@X[t]+np.diag([0,50,50,50]+[1000]*(3*n)),X[t].T@e[t]); z=(G.temp==y).values; f=X[t]@b; q[z]=X[z]@b; lo[z]=np.quantile(f,.05); hi[z]=np.quantile(f,.95)
    return q,lo,hi
def g(d,l='ap',q='qu',e=0,mas=0): L=d[l]; x=(d.runs-L)*(1 if mas else -1)+e; return pd.Series(np.where(x>0,d[q].fillna(1.89)-1,np.where(x<0,-1.,0)),d.index)
def r(u,d):
    if len(u)<10: return f'n {len(u)}'
    m=u.mean(); return f'n {len(u):4d} ROI {100*m:+5.1f}% z {m*len(u)/np.sqrt((((u-m).groupby(d.d).sum())**2).sum()):+.2f}'
if __name__=='__main__':
    A=rareza(G); ys=range(2014,2027); ys=[y for y in ys if y!=2020]; q,lo,hi=pred(A,ys); S=A[q<=lo]; N=S[S.temp.isin([2022,2023])]; print('T1 propio 2022-23',r(g(N),N),'| total 2014-26',r(g(S),S),{int(y):r(g(x),x) for y,x in S.groupby('temp')})
    print('T8 media peor total',r(g(S,e=-.5),S),'| cierre',r(g(S,'ci','cu'),S),'| 2014-19',r(g(S[S.temp<2020]),S[S.temp<2020]),'| 2021-26',r(g(S[S.temp>2020]),S[S.temp>2020]),'media peor 21-26',r(g(S[S.temp>2020],e=-.5),S[S.temp>2020]))
    q2,l2,_=pred(A,[2022,2023],tope=2022); x=A[q2<=l2]; print('T2 entrenado hasta 2021',r(g(x),x))
    print('T3 cierre',r(g(N,'ci','cu'),N),'media peor',r(g(N,e=-.5),N),'una peor',r(g(N,e=-1),N)); al=pd.read_pickle('../sbr_mlb/todas.pkl'); 
    for c in('draftkings','caesars','fanduel'): z=N.drop(columns=['ap','qu']).merge(al[al.casa==c][['pk','ap','au']].rename(columns={'au':'qu'}),on='pk'); print('   ',c,r(g(z),z))
    u=g(N); db=u.groupby(N.d).sum().nlargest(5).index; vb=u.groupby(N.venue).sum().nlargest(1).index; z=N[~N.d.isin(db)&~N.venue.isin(vb)]; print('T6 sin mejores',r(g(z),z)); print('por campo',{k:(len(v),round(v.sum(),1)) for k,v in u.groupby(N.v_nombre)}); print('por mes',{k:(len(v),round(v.mean()*100)) for k,v in u.groupby(N.mes)}); print('línea media',N.ap.mean().round(2),'todos',A[A.temp.isin([2022,2023])].ap.mean().round(2),'carreras−ap',(N.runs-N.ap).mean().round(2),'dw',N.dw.mean().round(1),'dt',N['dt'].mean().round(1),'cuota',N.qu.mean().round(3))
    print('solo lo que no marca la regla simple',r(g(N[~((N.dw<=-3)&(N['dt']<=-3))]),N[~((N.dw<=-3)&(N['dt']<=-3))]))
