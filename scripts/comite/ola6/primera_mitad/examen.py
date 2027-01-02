import pandas as pd,numpy as np,pickle,json,sys
from sklearn.ensemble import HistGradientBoostingClassifier as H
CI='--ciego' in sys.argv
S=pd.read_pickle('dat/S.pkl'); S['e']=S.id.str.split(':').str[1]; P,Q=pickle.load(open('dat/P.pkl','rb')); P['e']=P.espn.astype(str)
tr=S[S.f<'2026-06-01'].copy(); lt=tr[tr.m==15].groupby('liga').y.agg(['mean','size']); med=tr[tr.m==15].y.mean(); lr=((lt['mean']*lt['size']+100*med)/(lt['size']+100))
for d in(tr,S): d['lr']=d.liga.map(lr).fillna(med)
im=lambda x:np.where(x>0,100/(x+100),-x/(-x+100))
for d in(tr,S): d['pl']=im(d.ml); d['pv']=im(d.mv)
b=['m','g','dif','lr','ou','pl','pv']; v=b+['tir','pue','are','t10','p10','t5','cor','roj','pal','tmax']; kw=dict(max_iter=150,learning_rate=.04,max_leaf_nodes=12,min_samples_leaf=300,l2_regularization=5,random_state=0)
M0=H(**kw).fit(tr[b],tr.y); M1=H(**kw).fit(tr[v],tr.y); S['p0']=M0.predict_proba(S[b])[:,1]; S['p1']=M1.predict_proba(S[v])[:,1]
n=S[S.f>='2026-06-01']; ll=lambda p,y:-np.mean(y*np.log(p)+(1-y)*np.log(1-p)); print('a ciegas logloss sin remates',ll(n.p0,n.y).round(4),'con',ll(n.p1,n.y).round(4))
for t in(.1,.03,.01): k=n[n.m<=30].nlargest(int(t*(n.m<=30).sum()),'p1'); print(f'  modelo con remates, mejor {100*t:g}%: previsto {k.p1.mean():.3f} acierta {k.y.mean():.3f} n {len(k)}')
U={m:g[g.g==0][['tir','pue','t10']].quantile([.75,.9]) for m,g in tr.groupby('m')}; print({m:u.values.tolist() for m,u in U.items()}); U1={m:g[g.g==1].tir.quantile(.9) for m,g in tr.groupby('m')}
X=P.merge(S[['e','m','tir','pue','t10','p0','p1','lr','g']].rename(columns={'g':'gs'}),on=['e','m']); print('marcador igual en las dos fuentes',(X.g==X.gs).mean()); X=X[X.g==X.gs]; X['c']=X.p+.01+.05*X.p*(1-X.p)
X=X[~((X.s=='o')&X.gol)]; X['w']=np.where(X.s=='o',X.y==1,X.y==0); X=X[X.c.between(.15,.9)]; X['r']=X.w/X.c-1
ds=sorted(P.drop_duplicates('pid').f); c1,c2=ds[len(ds)//2],ds[3*len(ds)//4]; X['fa']=np.where(X.f<c1,1,np.where(X.f<c2,2,3)); print('cortes',c1,c2)
def z(x):
    if len(x)<5: return 0,0,0,0
    d=(x.r-x.r.mean()).groupby(x.f).sum(); return len(x),100*x.r.mean(),x.r.sum()/max(1e-9,np.sqrt((d**2).sum())),100*x.w.mean()
o=X[X.s=='o']; V={}
for th in(.03,.06):
    for nm,q in(('todos',o),('0-0',o[o.g==0]),('1 gol',o[o.g==1]),('2 goles',o[o.g==2])): V[f'1 modelo +{100*th:.0f} {nm}']=q[q.p1-q.c>=th]
for m in(20,25,30):
    q=o[(o.g==0)&(o.m==m)]; u=U[m]
    for c,l in(('tir','remates'),('pue','a puerta')):
        for k in(.75,.9): V[f'2 0-0 min{m} {l} p{100*k:.0f}']=q[q[c]>=u.loc[k,c]]
    V[f'3 0-0 min{m} últimos10 p90']=q[q.t10>=u.loc[.9,'t10']]; q1=o[(o.g==1)&(o.m==m)]; V[f'4 1 gol min{m} remates p90']=q1[q1.tir>=U1[m]]; V[f'5 0-0 liga goleadora min{m} p75']=q[(q.lr>=lr.quantile(.67))&(q.tir>=u.loc[.75,'tir'])]
pas=[]
for k,q in V.items():
    q=q.sort_values(['pid','m']).drop_duplicates('pid'); a,b_,c=[z(q[q.fa==i]) for i in(1,2,3)]; ok=a[0]>=60 and b_[0]>=30 and a[1]>0 and b_[1]>0 and a[2]>=1 and b_[2]>=1; pas+=[k]*int(ok)
    print(k.ljust(34),f'ENT n{a[0]:4d} {a[1]:+6.1f}% z{a[2]:+.2f} ac{a[3]:.0f} | ELE n{b_[0]:4d} {b_[1]:+6.1f}% z{b_[2]:+.2f} ac{b_[3]:.0f} |',(f'CIEGO n{c[0]} {c[1]:+.1f}% z{c[2]:+.2f} ac{c[3]:.0f}' if CI and ok else f'ciego n{c[0]}'),'PASA' if ok else '')
print('pasan',pas)
y=X[X.fa<3]; 
for s in 'ou': q=y[y.s==s]; print('referencia, comprar siempre',s,[z(q[q.g==g]) for g in(0,1,2)])
q=y[y.s=='o']; L=lambda p:np.log(p/(1-p)); A=np.c_[np.ones(len(q)),L(q.p),L(q.p1)-L(q.p0)]; t=q.w.astype(float).values; be=np.zeros(3)
for _ in range(25): p=1/(1+np.exp(-A@be)); HH=np.linalg.inv((A*(p*(1-p))[:,None]).T@A); be=be+HH@(A.T@(t-p))
sc=pd.DataFrame(A*(t-p)[:,None]).groupby(q.pid.values).sum().values; se=np.sqrt(np.diag(HH@(sc.T@sc)@HH)); print('resultado ~ precio + remates: coef',be.round(2),'z',(be/se).round(2))
print('pagado a 0-0',{a:round(1/b,2) for a,b in q[q.g==0].groupby('m').c.mean().items()},'acierto',{a:round(b,3) for a,b in q[q.g==0].groupby('m').w.mean().items()})
# 6 previa
E_=json.load(open('/tmp/claude-0/s/121186258727/scratchpad/fc/fc.json')) if False else None
q=Q[(Q.c=='ht')&(Q.L==.5)&(Q.s=='o')].copy(); q['lr']=q.liga.map(lr); q=q[q.lr>=lr.quantile(.67)]; q['c']=q.p+.01+.05*q.p*(1-q.p); q['w']=q.h>.5; q['r']=q.w/q.c-1; q['fa']=np.where(q.f<c1,1,np.where(q.f<c2,2,3)); print('6 previa liga goleadora',[z(q[q.fa==i]) for i in(1,2)])
