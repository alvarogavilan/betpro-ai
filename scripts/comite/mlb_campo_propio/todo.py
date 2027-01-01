exec(open('modelo.py').read().split("E_=A.temp.between")[0]); from collections import defaultdict,deque
A['o_']=np.arange(len(A)); o=A.sort_values(['dd','pk']).index; M=defaultdict(list); LN=defaultdict(lambda:deque(maxlen=10)); PK=defaultdict(lambda:[0.,0]); F=np.zeros((len(A),4)); d_=pd.to_datetime(A.dd).values.astype('datetime64[D]').astype(int); med=8.7; pend=[]
cols=A[['ump','venue','loc_id','vis_id','temp','ap','e']].values
def mem(k,d): v=[x for t,x in M[k] if d-t<=365]; return sum(v)/(len(v)+40)
ult=None
for i in o:
    d=d_[i]
    if d!=ult:
        for jj in pend:
            u,v,l,w,y,ap,e=cols[jj]; [M[k].append((d_[jj],e)) for k in(('u',u),('v',v,y),('t',l),('t',w))]; ex=PK[v]; base=np.mean([np.mean(LN[l]) if LN[l] else med,np.mean(LN[w]) if LN[w] else med]); ex[0]+=ap-base; ex[1]+=1; LN[l].append(ap-(ex[0]/(ex[1]+20))); LN[w].append(ap-(ex[0]/(ex[1]+20)))
        pend=[]; ult=d
    u,v,l,w,y,ap,e=cols[i]; base=np.mean([np.mean(LN[l]) if LN[l] else med,np.mean(LN[w]) if LN[w] else med]); F[i]=[mem(('u',u),d)*3,mem(('v',v,y),d)*3,(mem(('t',l),d)+mem(('t',w),d))*2,ap-base-PK[v][0]/(PK[v][1]+20)]; pend.append(i)
X0=X; g0=G.shape[1]
def aj(X,ng,L=1000):
    p=np.full(len(A),np.nan); hi=p.copy(); lo=p.copy()
    for y in range(2014,2027):
        tr=(A.temp<y).values; te=(A.temp==y).values
        if not te.any(): continue
        R=np.diag([0]+[50]*(ng-1)+[L]*(X.shape[1]-ng)); b=np.linalg.solve(X[tr].T@X[tr]+R,X[tr].T@A.e[tr]); q=X[tr]@b; p[te]=X[te]@b; hi[te],lo[te]=np.quantile(q,.95),np.quantile(q,.05)
    return p,hi,lo,b
E_=A.temp.between(2014,2017).values; C_=(A.temp>=2018).values; act=((A['dt']>=14.1)|(A.I>=29.7)).values
for nom,XX,ng in(('solo tiempo',X0,g0),('todo',np.c_[G,F,Z],g0+4),('sin tiempo',np.c_[np.ones(len(A)),F],5)):
    p,hi,lo,b=aj(XX,ng); a,b_=p>=hi,p<=lo; o_=j(A[E_],a[E_],b_[E_]); print(f'{nom}: ELEGIR {100*o_[0]:+.1f}% z {o_[1]:.2f} n {o_[2]} | Más {r(A[a&E_],1)} | Menos {r(A[b_&E_],0)} | corr {np.corrcoef(p[E_],A.e[E_])[0,1]:.3f}',np.round(b[g0:g0+4],3) if nom=='todo' else '')
    if nom=='todo': T_=(p,a,b_,o_)
    if nom=='solo tiempo': ref=o_[0]
if T_[3][0]>ref and T_[3][1]>1:
    p,a,b_,_=T_; print('CIEGO Más',r(A[a&C_],1),'| sin lo activo',r(A[a&C_&~act],1),'| Menos',r(A[b_&C_],0),'corr',np.corrcoef(p[C_],A.e[C_])[0,1].round(3)); print('media peor Menos',r(A[b_&C_].assign(ap=A.ap[b_&C_]-.5),0),'| Más',r(A[a&C_].assign(ap=A.ap[a&C_]+.5),1)); print({int(y):(r(A[a&(A.temp==y).values],1),r(A[b_&(A.temp==y).values],0)) for y in sorted(A.temp[C_].unique())})
