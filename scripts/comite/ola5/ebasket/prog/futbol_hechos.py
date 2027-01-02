# HECHOS sin precio con los resultados de Kalshi (hasta 11/12) y solape con nuestras ligas. No calcula ganancias.
import pickle,json,collections,numpy as np,datetime
D='/home/user/ag_datos/ola5/ebasket/'; L=pickle.load(open(D+'res_KXESOCCERGAME.pkl','rb')); n=len(L)
J=collections.Counter(p.lower() for x in L for p in x[1:3]); V=collections.defaultdict(collections.Counter)
for l in open('/home/user/ag_datos/esoccer/resultados.jsonl'):
    r=json.loads(l); s,a,b=r['k'].split('|'); V[s][a]+=1; V[s][b]+=1
for s in V: k=[p for p in V[s] if p in J]; print(s,'jugadores',len(V[s]),'también en Kalshi',len(k),'partidos-jugador Kalshi cubiertos %.2f'%(sum(J[p] for p in k)/sum(J.values())))
for k in(12000,15000,20000): print(k,datetime.datetime.fromtimestamp(L[k-1][0]-18000,datetime.timezone.utc))
t=np.array([x[0] for x in L]); y=np.array([x[5] for x in L]); print('horas entre salidas mismos dos',end=' ')
U={}; g=[]
for x in L:
    k=frozenset(x[1:3]); 
    if k in U and x[0]-U[k][0]<43200: g.append((x[0]-U[k][0])/3600)
    U[k]=(x[0],)
print(len(g),np.percentile(g,[10,50,90]).round(2)); z=[datetime.datetime.fromisoformat(x[6].replace('Z','+00:00')).timestamp()-x[0] for x in L if x[6]]; print('minutos hasta cierre',(np.percentile(z,[1,5,25,50,75,95,99])/60).round(1))
# fuerza (Elo con empate = medio punto) y empate esperado según igualdad, aprendidos con partidos 1-15000
E=collections.defaultdict(float); d=np.zeros(n)
for i,x in enumerate(L):
    d[i]=E[x[1]]-E[x[2]]; u=(1,.5,0)[x[5]]-1/(1+np.exp(-d[i])); E[x[1]]+=.08*u; E[x[2]]-=.08*u
A=np.arange(n)<15000; B=~A; W=np.arange(n)>2500; X=np.c_[np.ones(n),d**2]
from scipy.optimize import minimize
f=lambda w:-np.mean(np.where(y[A&W]==1,1,0)*(X[A&W]@w)-np.log1p(np.exp(X[A&W]@w))); w=minimize(f,[-1.6,0]).x; p=1/(1+np.exp(-X@w)); print('empate base',y[A&W].__eq__(1).mean().round(4),'pesos',w.round(3))
def ind(m,k0=30,par=False):
    O=collections.defaultdict(float); Q=collections.defaultdict(float)
    for i in np.where(m&W)[0]:
        for s in([frozenset(L[i][1:3])] if par else L[i][1:3]): O[s]+=y[i]==1; Q[s]+=p[i]
    b=sum(O.values())/sum(Q.values()); return {s:(O[s]+k0*b)/(Q[s]+k0) for s in Q},Q,O
IA,QA,OA=ind(A); IB,QB,OB=ind(B); k=[s for s in IA if s in IB and QA[s]>15 and QB[s]>15]; a,b=np.array([OA[s]/QA[s] for s in k]),np.array([OB[s]/QB[s] for s in k]); print('jugadores',len(k),'corr índice 1.ª→2.ª mitad %.2f'%np.corrcoef(a,b)[0,1],'dispersión real %.3f azar %.3f'%(a.std(),np.mean([1/np.sqrt(QA[s]/(1-.16)) for s in k])))
v=np.array([ (IA.get(x[1],1)+IA.get(x[2],1))/2 for x in L]); c=np.quantile(v[A&W],[1/3,2/3,.9])
for nm,m in(('bajo',v<=c[0]),('medio',(v>c[0])&(v<=c[1])),('alto',v>c[1]),('10 % más alto',v>c[2])): q=B&m; print(nm,q.sum(),'empate %.4f esperado %.4f'%((y[q]==1).mean(),p[q].mean()),'z %.2f'%(((y[q]==1).mean()-p[q].mean())/np.sqrt(.16*.84/q.sum())))
PA,RA,SA=ind(A,15,True); v=np.array([PA.get(frozenset(x[1:3]),np.nan) for x in L]); c=np.nanquantile(v[A&W],[1/3,2/3])
for nm,m in(('pareja baja',v<=c[0]),('pareja alta',v>c[1])): q=B&m; print(nm,q.sum(),'empate %.4f esperado %.4f'%((y[q]==1).mean(),p[q].mean()))
S=sorted(k,key=lambda s:-OA[s]/QA[s]); print([(s,round(OA[s]/QA[s],2),round(OB[s]/QB[s],2)) for s in S[:8]+S[-8:]])
