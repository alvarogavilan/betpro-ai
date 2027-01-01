exec(open('modelo.py').read().split("E_=A.temp.between")[0]); L=1000; T_=(A.temp>=2014).values
def menos(): p,hi,lo=ajusta(L); return (p<=lo)&T_,p
m,p=menos(); Q=A[m]; u=pd.Series(ga(Q,Q.ap,0),Q.index); print('1 total',r(Q,0)); print('2 cuota real',r(Q[Q.qu.notna()],0),'media',Q.qu.mean().round(3))
def rl(d,x): d=d.assign(ap=d.ap+x); return r(d,0)
print('3 media peor',rl(Q,-.5)); db=u.groupby(Q.dd).sum().nlargest(5).index; vb=u.groupby(Q.venue).sum().idxmax(); print('4',r(Q[~Q.dd.isin(db)&(Q.venue!=vb)],0)); print('7 cierre',r(Q.assign(ap=Q.ci)[Q.ci.notna()],0),'mov',(Q.ci-Q.ap).mean().round(2)); print('8',r(Q[Q.temp<2020],0),'|',r(Q[Q.temp>2020],0))
print('por mes',{int(k):r(v,0) for k,v in Q.groupby('mes')}); print('por año',{int(k):r(v,0) for k,v in Q.groupby('temp')}); print('campos',Q.groupby('venue').size().sort_values().tail(6).to_dict(),'mejor',vb); print('frío raro medio °F',Q['dt'].mean().round(1),'viento',Q.dw.mean().round(1),'| sin frío (dt>-3)',r(Q[Q['dt']>-3],0),'| viento no en contra (dw>-3)',r(Q[Q.dw>-3],0)); w=lambda x:(Q.runs<Q.ap+x).sum()/((Q.runs!=Q.ap+x).sum()); print('aciertos 0,+1,+2',[round(100*w(x),1) for x in(0,1,2)],'todos',[round(100*(A.runs<A.ap+x).sum()/(A.runs!=A.ap+x).sum(),1) for x in(0,1,2)],'control todo Menos',r(A[T_],0))
# 5 normales solo con años anteriores
B=A.copy(); S0=X.copy()
def prev(c):
    o=np.full(len(A),np.nan)
    for (v,me,pe),g in A.groupby(['venue','mes','per']):
        for y in g.temp.unique():
            h=A[(A.venue==v)&(A.mes==me)&(A.temp<y)&((A.per==pe)|(pe!='2011-19'))]; 
            if pe!='2011-19' and (h.per==pe).sum()>=15: h=h[h.per==pe]
            i=g.index[g.temp==y]; o[i]=A[c][i]-(h[c].mean() if len(h)>=15 else np.nan)
    return o
un,vn,dt,dw=(prev(c) for c in('u','v','Tp','fu')); ok=~np.isnan(un+vn+dt+dw); Xo=X.copy(); un,vn,dt,dw=(np.nan_to_num(x) for x in(un,vn,dt,dw)); Z[:]=0; Z[r_,iv]=un/5; Z[r_,n+iv]=vn/5; Z[r_,2*n+iv]=dt/10; X=np.c_[np.ones(len(A)),dw/5,dt/10,dw*dt/50,Z]; m2,_=menos(); print('5 normal de años anteriores',r(A[m2&ok],0),'| 2021-26',r(A[m2&ok&(A.temp>2020).values],0)); X=Xo
# 6 azar
rg=np.random.default_rng(3); real=u.mean(); cl=[g.index.values for _,g in A.groupby(['venue','mes','temp'])]; W=X[:,1:].copy(); s=[]
import time; t0=time.time()
for k in range(300):
    pm=r_.copy()
    for g in cl: pm[g]=rg.permutation(g)
    X=np.c_[np.ones(len(A)),W[pm]]; mm,_=menos(); s.append(np.nanmean(ga(A[mm],A.ap[mm],0)))
    if time.time()-t0>60: break
print('6 azar: media %.1f%%, lo superan %.1f%% de %d'%(100*np.mean(s),100*np.mean(np.array(s)>=real),len(s)))
