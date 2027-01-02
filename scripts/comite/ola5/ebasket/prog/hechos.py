import pickle,numpy as np,collections,sys,datetime
from scipy.optimize import minimize
D='/home/user/ag_datos/ola5/ebasket/'; S=sys.argv[1]; L=pickle.load(open(D+f'res_{S}.pkl','rb')); n=len(L)
c=lambda m,d:datetime.datetime(2026,m,d,5,tzinfo=datetime.timezone.utc).timestamp()
t=np.array([r['t'] for r in L]); y=np.array([r['ga'] for r in L]); F=np.where(t<c(11,8),0,np.where(t<c(12,1),1,2))
print('partidos por época',[int((F==k).sum()) for k in(0,1,2)],'gana el primero %.3f'%y.mean())
def elo(K,Ke=0):
    R=collections.defaultdict(float); E=collections.defaultdict(float); o=np.zeros((n,2))
    for i,r in enumerate(L):
        d=R[r['a']]-R[r['b']]; e=E[r['ea']]-E[r['eb']]; o[i]=d,e; p=1/(1+np.exp(-(d+e))); u=r['ga']-p
        R[r['a']]+=K*u; R[r['b']]-=K*u; E[r['ea']]+=Ke*u; E[r['eb']]-=Ke*u
    return o,dict(R)
ll=lambda p,y:-np.mean(y*np.log(p)+(1-y)*np.log(1-p))
def fit(X,y):
    f=lambda w:ll(np.clip(1/(1+np.exp(-X@w)),1e-6,1-1e-6),y); r=minimize(f,np.zeros(X.shape[1]),method='BFGS'); return r.x,np.sqrt(np.diag(r.hess_inv)/len(y))
W=t>t[0]+7*86400
best=min((ll(1/(1+np.exp(-elo(K)[0].sum(1)[W&(F==0)])),y[W&(F==0)]),K) for K in(.02,.04,.06,.08,.12,.2)); K=best[1]; print('K',K,'azar .6931')
o,R=elo(K); oe,_=elo(K,.03); d=o[:,0]
for k in(0,1,2): print(k,'Elo %.4f'%ll(1/(1+np.exp(-d[W&(F==k)])),y[W&(F==k)]),'Elo+equipo %.4f'%ll(1/(1+np.exp(-oe.sum(1)[W&(F==k)])),y[W&(F==k)]))
H=collections.defaultdict(list); P={}; C=np.zeros((n,7)); pr=collections.defaultdict(list)
p=1/(1+np.exp(-d))
for i,r in enumerate(L):
    v=[]
    for s in 'ab':
        h=H[r[s]]; g=[x for x in h if r['t']-x[0]<3*3600]; des=r['t']-h[-1][0] if h else 1e9
        v.append((len(g),float(des>8*3600),h[-1][1]*2-1 if h and des<6*3600 else 0))
    C[i,:3]=[v[0][j]-v[1][j] for j in range(3)]
    q=P.get(frozenset((r['a'],r['b']))); 
    if q and r['t']-q[0]<12*3600: C[i,3]=1 if q[1]==r['a'] else -1
    z=pr[frozenset((r['a'],r['b']))]
    if len(z)>=5: m=sum(z)/(len(z)+10); C[i,4]=m if r['a']<r['b'] else -m
    C[i,5]=1; C[i,6]=oe[i,1]
    for s,w in(('a',r['ga']),('b',1-r['ga'])): H[r[s]].append((r['t'],w))
    P[frozenset((r['a'],r['b']))]=(r['t'],r['a'] if r['ga'] else r['b']); u=r['ga']-p[i]; z.append(u if r['a']<r['b'] else -u)
nom=['cansancio: partidos 3 h','1.ª partida tras 8 h','ganó la última','ganó el cruce anterior del día','residuo de la pareja','ser el primero nombrado','fuerza del equipo']
print('señal: coeficiente (z) por época, añadida al Elo')
for j,nm in enumerate(nom):
    s=[]
    for k in(0,1,2):
        m=W&(F==k); w,e=fit(np.c_[d[m],C[m,j]],y[m]); s.append(f'{w[1]:+.3f} ({w[1]/e[1]:+.1f})')
    print(f'{nm:32s}',' | '.join(s))
# persistencia del residuo por jugador y efecto horario
mid=np.median(t[W]); a=collections.defaultdict(lambda:[[],[]])
for i in np.where(W)[0]:
    for s,u in(('a',y[i]-p[i]),('b',p[i]-y[i])): a[L[i][s]][int(t[i]>mid)].append(u)
Q=[(np.mean(v[0]),np.mean(v[1]),len(v[0]),len(v[1])) for v in a.values() if min(map(len,v))>=40]; Q=np.array(Q); print('persistencia residuo jugador: jugadores',len(Q),'corr %.2f'%np.corrcoef(Q[:,0],Q[:,1])[0,1])
# irregularidad: |p-.5| real frente a esperado por jugador
b=collections.defaultdict(lambda:[[],[]])
for i in np.where(W)[0]:
    fav=(y[i]-.5)*np.sign(d[i])*2; esp=abs(2*p[i]-1)
    for s in 'ab': b[L[i][s]][int(t[i]>mid)].append(fav-esp)
Q=np.array([(np.mean(v[0]),np.mean(v[1])) for v in b.values() if min(map(len,v))>=40]); print('persistencia «gana el que debe» por jugador corr %.2f'%np.corrcoef(Q[:,0],Q[:,1])[0,1])
# calibración
for lo,hi in((0,.25),(.25,.35),(.35,.45),(.45,.55),(.55,.65),(.65,.75),(.75,1)):
    m=W&(F>0)&(p>=lo)&(p<hi)
    if m.sum()>20: print(f'{lo}-{hi} n {m.sum()} esperado {p[m].mean():.3f} real {y[m].mean():.3f}',end=' ; ')
print(); print(sorted(((round(v,2),k) for k,v in R.items()),reverse=True))
