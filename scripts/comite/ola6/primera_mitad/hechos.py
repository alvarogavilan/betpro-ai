import json,collections,numpy as np,pandas as pd
d=json.load(open('/tmp/claude-0/s/121186258727/scratchpad/fc/fc.json')); L=d['ligas']; nom=lambda l:f"{L[l]['pais']} {L[l]['nombre']}"
P=sorted([p for p in d['partidos']],key=lambda p:p[1]); hl=collections.defaultdict(lambda:[0.,0.]); he=collections.defaultdict(lambda:[0.,0.]); R=[]
for p in P:
    if p[4] is not None and p[5] is not None: y=p[4]+p[5]>0
    elif p[8] is not None and len([x for x in p[8].split(',') if x])==(p[6] or 0)+(p[7] or 0): y=any(int(x.split('+')[0])<=45 for x in p[8].split(',') if x)
    else: continue
    l,f,a,b=p[:4]; A,B,G=he[a],he[b],hl[l]
    if G[0]>=60 and A[0]>=6 and B[0]>=6:
        q=G[1]/G[0]; K=25; R.append((l,f,y,q,(A[1]+K*q)/(A[0]+K),(B[1]+K*q)/(B[0]+K),A[0],B[0]))
    for z,dec in((A,.985),(B,.985),(G,.997)): z[0]=z[0]*dec+1; z[1]=z[1]*dec+y
D=pd.DataFrame(R,columns='l f y q a b na nb'.split()); lg=lambda p:np.log(p/(1-p)); X=np.c_[lg(D.q),lg(D.a)-lg(D.q),lg(D.b)-lg(D.q)]
from sklearn.linear_model import LogisticRegression
tr=(D.f<20250701).values; m=LogisticRegression(C=1e3).fit(X[tr],D.y[tr]); D['p']=m.predict_proba(X)[:,1]; C=D[~tr]; print('coefs',m.coef_.round(2),'a ciegas',len(C),'media',round(C.y.mean()*100,1))
for t in (.5,.25,.1,.05,.02,.01): 
    z=C[C.p>=C.p.quantile(1-t)]; print(f'mejor {100*t:g} %: n {len(z)} previsto {100*z.p.mean():.1f} acierta {100*z.y.mean():.1f} % · cuota justa {1/z.y.mean():.2f}')
g=C.groupby('l').agg(n=('y','size'),y=('y','mean'),p=('p','mean')); g=g[g.n>=150].sort_values('y',ascending=False); g.index=[nom(i) for i in g.index]; print((g.head(25)*[1,100,100]).round(1).to_string())
F=C[C.l.map(lambda i:L[i]['pais'] in('Finland','New-Zealand','Iceland','Estonia','Hong-Kong','Singapore','Malaysia'))].groupby('l').agg(n=('y','size'),y=('y','mean')); F.index=[nom(i) for i in F.index]; print((F*[1,100]).round(1).to_string())
# se repite?
D['t']=np.where(D.f<20250101,1,2); w=D.groupby(['l','t']).y.agg(['mean','size']).unstack(); w=w[(w['size']>=150).all(axis=1)]; print('liga: correlación entre épocas',round(w['mean'].corr().iloc[0,1],2),len(w),'desv',w['mean'].std().round(3).tolist())
top=w['mean'][1].nlargest(20).index; print('las 20 mejores de antes:',round(100*w['mean'][1][top].mean(),1),'-> después',round(100*w['mean'][2][top].mean(),1))
for lo,hi in ((0,.6),(.6,.65),(.65,.7),(.7,.75),(.75,.8),(.8,1)): 
    z=C[(C.p>=lo)&(C.p<hi)]; print('calibración',lo,hi,len(z),round(100*z.p.mean(),1),round(100*z.y.mean(),1))
