import sys; sys.path.insert(0,'/home/user/ag_datos/ola5/ebasket/prog')
from carga import carga; from motor import *; import math,collections
from scipy.optimize import minimize
S=sys.argv[1] if len(sys.argv)>1 else 'KXEBASKETBALLGAME'
L,mal=carga(S); n=len(L); lg=lambda p:math.log(min(max(p,.01),.99)/(1-min(max(p,.01),.99)))
print(n,mal,'épocas',collections.Counter(epoca(r['t']) for r in L))
TP=360; MOM=(15,25,35)
# --- memoria solo con partidos ya terminados
elo=collections.defaultdict(float); H=collections.defaultdict(list); RJ=collections.defaultdict(list); RP=collections.defaultdict(list); RE=collections.defaultdict(list); R25=collections.defaultdict(list); R35=collections.defaultdict(list); UC={}; pend=[]
enc=lambda h,m,N0:sum(h)/(len(h)+N0) if len(h)>=m else None
for r in L:
    t=r['t']-TP; que=[]
    for x in pend:
        if x['fin'] and x['fin']<t:
            d=x['d']; u=x['ga']-1/(1+math.exp(-d)); elo[x['a']]+=.08*u; elo[x['b']]-=.08*u
            for s,w in(('a',1),('b',-1)):
                H[x[s]].append((x['t'],int((x['ga']==1)==(s=='a'))))
                if x['pm'] is not None: RJ[x[s]].append(w*(x['ga']-x['pm'])); RE[x['e'+s]].append(w*(x['ga']-x['pm']))
                if x['l'][25] is not None: R25[x[s]].append(w*(x['ga']-x['l'][25]))
                z=x['l'][35]
                if z is not None and .3<=z<=.7: R35[x[s]].append(w*(x['ga']-z))
            k=tuple(sorted((x['a'],x['b'])))
            if x['pm'] is not None: RP[k].append((1 if x['a']==k[0] else -1)*(x['ga']-x['pm']))
            UC[k]=(x['t'],x['a'] if x['ga'] else x['b'])
        else: que.append(x)
    pend=que; r['d']=elo[r['a']]-elo[r['b']]; r['nh']=min(len(H[r['a']]),len(H[r['b']]))
    r['pm']=medio(r,t); r['l']={m:medio(r,r['t']+60*m) for m in MOM}; r['pm30']=medio(r,t-1800)
    for s in 'ab':
        h=H[r[s]]; r['c'+s]=sum(r['t']-x[0]<10800 for x in h); r['des'+s]=(r['t']-h[-1][0])/3600 if h else None
        r['rj'+s]=enc(RJ[r[s]],40,40); r['re'+s]=enc(RE[r['e'+s]],40,40); r['r25'+s]=enc(R25[r[s]],40,40); r['r35'+s]=enc(R35[r[s]],25,25)
    k=tuple(sorted((r['a'],r['b']))); z=enc(RP[k],6,8); r['rp']=None if z is None else z*(1 if r['a']==k[0] else -1)
    u=UC.get(k); r['uc']=u[1] if u and r['t']-u[0]<43200 else None
    pend.append(r)
A=[r for r in L if r['pm'] is not None]; print('con precio previo',len(A),'horquilla media', np.mean([q(r['va'],r['t']-TP)[1]-q(r['va'],r['t']-TP)[0] for r in A]).round(3))
ll=lambda p,y:-np.mean(y*np.log(p)+(1-y)*np.log(1-p)); cl=lambda p:np.clip(p,.01,.99)
X=np.array([[lg(r['pm']),r['d']] for r in A]); Y=np.array([r['ga'] for r in A]); ep=np.array([epoca(r['t']) for r in A]); ok=np.array([r['nh']>=10 for r in A])
f=lambda w,m:ll(cl(1/(1+np.exp(-X[m]@w))),Y[m]); w=minimize(f,[1,0],args=(ok&(ep==0),)).x; print('pesos precio, Elo',w.round(2))
for e in(0,1): m=ok&(ep==e); print('época',e,'precio %.4f Elo %.4f mezcla %.4f'%(ll(cl(np.array([r['pm'] for r in A])[m]),Y[m]),ll(1/(1+np.exp(-X[m,1])),Y[m]),f(w,m)))
for r in L: r['mz']=1/(1+math.exp(-(w[0]*lg(r['pm'])+w[1]*r['d']))) if r['pm'] is not None and r['nh']>=10 else None
op={'a':'b','b':'a'}; P=prueba; tp=lambda r:r['t']-TP
print('\n== PREVIAS')
for u in(.03,.05,.08):
    def g(i,r,u=u):
        if r['mz'] is None: return
        for s in 'ab':
            x=q(r['v'+s],tp(r))
            if x and (r['mz'] if s=='a' else 1-r['mz'])-x[1]>=u: return s,tp(r)
    P(f'P1 Elo+precio ≥ {u} sobre el vendedor',L,g)
ind=lambda a,b,u:None if a is None or b is None else 'a' if a-b>=u else 'b' if b-a>=u else None
def par(nom,f,t=tp):
    P(nom+' → a favor',L,lambda i,r:(f(r),t(r)) if f(r) else None); P(nom+' → en contra',L,lambda i,r:(op[f(r)],t(r)) if f(r) else None)
par('P2 descansado (rival 2+ partidos más en 3 h)',lambda r:'a' if r['cb']-r['ca']>=2 else 'b' if r['ca']-r['cb']>=2 else None)
fr=lambda r,s:r['des'+s] is not None and r['des'+s]>=8
par('P3 primera partida tras 8 h, el rival no',lambda r:None if fr(r,'a')==fr(r,'b') else 'a' if fr(r,'a') else 'b')
par('P4 ganó el cruce anterior del día',lambda r:None if not r['uc'] else 'a' if r['uc']==r['a'] else 'b')
hny=lambda r:datetime.datetime.fromtimestamp(r['t'],NY).hour//6
for h in range(4):
    for fa in(1,0): P(f'P5 {"favorito" if fa else "no favorito"} {6*h}-{6*h+6} h NY',L,lambda i,r:None if r['pm'] is None or hny(r)!=h else (('a' if (r['pm']>=.5)==bool(fa) else 'b'),tp(r)))
for u in(.04,.07): P(f'P6 índice de jugador ≥ {u}',L,lambda i,r:(ind(r['rja'],r['rjb'],u),tp(r)) if ind(r['rja'],r['rjb'],u) else None)
P('P7 índice de pareja ≥ .08',L,lambda i,r:None if r['rp'] is None or abs(r['rp'])<.08 else ('a' if r['rp']>0 else 'b',tp(r)))
P('P8 índice de equipo ≥ .04',L,lambda i,r:(ind(r['rea'],r['reb'],.04),tp(r)) if ind(r['rea'],r['reb'],.04) else None)
par('P9 subió ≥ 4 cént. en 30 min',lambda r:None if r['pm'] is None or r['pm30'] is None or abs(r['pm']-r['pm30'])<.04 else 'a' if r['pm']>r['pm30'] else 'b')
P('P10 primer nombrado',L,lambda i,r:('a',tp(r)))
print('\n== DIRECTO')
def vivo(r,m): return r['t']+60*m<(r['fin'] or 0)-60
TQ={1:25,2:35}   # minuto en que el cuarto 1 / el descanso ya ha acabado: se confirma con tiempos.py
if len(sys.argv)>3: TQ={1:int(sys.argv[2]),2:int(sys.argv[3])}
def mar(r,k): return OR*(sum(r['hq'][:k])-sum(r['aq'][:k])) if len(r['hq'])>=4 and len(r['aq'])>=4 else None
c=[(sum(r['hq'])>sum(r['aq']))==bool(r['ga']) for r in L if r['hq'] and r['aq'] and epoca(r['t'])==0]; OR=1 if not c or np.mean(c)>=.5 else -1
print('marcador coherente con el resultado',np.mean(c).round(3) if c else None,'(una sola orientación para todos, no se quita ninguno)')
for k,us in((1,(5,9)),(2,(7,12))):
    for u in us:
        fn=lambda r:None if mar(r,k) is None or abs(mar(r,k))<u or not vivo(r,TQ[k]) else 'a' if mar(r,k)>0 else 'b'
        par(f'D{k} gana por ≥ {u} tras el {"1.er cuarto" if k==1 else "descanso"} (min {TQ[k]})',fn,lambda r:r['t']+60*TQ[k])
def lv(r,m): return r['l'][m] if vivo(r,m) else None
for m in MOM:
    P(f'D3 favorito ≥.60 cae a ≤.45 al min {m} → favorito',L,lambda i,r:None if r['pm'] is None or lv(r,m) is None else ('a',r['t']+60*m) if r['pm']>=.6 and lv(r,m)<=.45 else ('b',r['t']+60*m) if r['pm']<=.4 and lv(r,m)>=.55 else None)
    P(f'D4 no favorito ≤.40 sube a ≥.55 al min {m} → él',L,lambda i,r:None if r['pm'] is None or lv(r,m) is None else ('b',r['t']+60*m) if r['pm']>=.6 and lv(r,m)<=.45 else ('a',r['t']+60*m) if r['pm']<=.4 and lv(r,m)>=.55 else None)
    for u in(.8,.9): P(f'D5 va por encima de {u} al min {m} → él',L,lambda i,r:None if lv(r,m) is None or max(lv(r,m),1-lv(r,m))<u else ('a' if lv(r,m)>.5 else 'b',r['t']+60*m))
    P(f'D6 va por debajo de .20 al min {m} → él',L,lambda i,r:None if lv(r,m) is None or min(lv(r,m),1-lv(r,m))>.2 else ('b' if lv(r,m)>.5 else 'a',r['t']+60*m))
par('D7 índice de remontada min 25 ≥ .04',lambda r:ind(r['r25a'],r['r25b'],.04) if vivo(r,25) else None,lambda r:r['t']+1500)
P('D8 igualado .40-.60 al min 35, índice de finales ≥ .05',L,lambda i,r:None if lv(r,35) is None or not .4<=lv(r,35)<=.6 or not ind(r['r35a'],r['r35b'],.05) else (ind(r['r35a'],r['r35b'],.05),r['t']+2100))
def caida(r,a,z):
    p=[medio(r,r['t']+60*m) for m in range(a-3,z)]
    for j in range(3,len(p)):
        m=a+j-3
        if p[j] is not None and p[j-3] is not None and abs(p[j]-p[j-3])>=.15 and vivo(r,m): return ('b' if p[j]>p[j-3] else 'a'),r['t']+60*m
for nom,a,z in(('min 3-20',3,20),('min 20-60',20,60)):
    Z=[caida(r,a,z) for r in L]
    P(f'D9 cae ≥ 15 cént. en 3 min, {nom} → el que cae',L,lambda i,r:Z[i]); P(f'D9 … {nom} → el que sube',L,lambda i,r:(op[Z[i][0]],Z[i][1]) if Z[i] else None)
print('\nvariantes',len(RES),'pasan',[x[0] for x in RES if x[2]])
if 'ABRE' in sys.argv:
    for x in RES:
        if x[2]: print('CIEGO',x[0],resumen(x[3][2]))
