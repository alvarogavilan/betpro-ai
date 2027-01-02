import sys; sys.path.insert(0,'/home/user/ag_datos/ola5/ebasket/prog')
from madden_base import *; import math; from scipy.optimize import minimize
L=base(); AB='ab'; op={'a':'b','b':'a'}; lg=lambda p:math.log(min(max(p,.02),.98)/(1-min(max(p,.02),.98)))
eA=lambda t:0 if t<c(11,11) else 1 if t<c(12,12) else 2
eB=lambda t:None if t<c(12,1) else 0 if t<c(12,7) else 1 if t<c(12,12) else 2
DT=int(sys.argv[sys.argv.index('DT')+1]) if 'DT' in sys.argv else 0; TQ={1:8+DT,2:12+DT,3:16+DT}
elo=collections.defaultdict(float); RJ=collections.defaultdict(list); RP=collections.defaultdict(list); NJ=collections.Counter(); UC={}; pend=[]
enc=lambda h,m,k:sum(h)/(len(h)+k) if len(h)>=m else None
for r in L:
    t=r['t']-360; k=tuple(sorted((r['a'],r['b']))); que=[]
    for x in pend:
        if x['fin']<t:
            u=x['ga']-1/(1+math.exp(-x['d'])); elo[x['a']]+=.08*u; elo[x['b']]-=.08*u; kk=tuple(sorted((x['a'],x['b'])))
            NJ[x['a']]+=1; NJ[x['b']]+=1
            if x['pm'] is not None: e=x['ga']-x['pm']; RJ[x['a']].append(e); RJ[x['b']].append(-e); RP[kk].append(e if x['a']==kk[0] else -e)
            UC[kk]=(x['t'],x['a'] if x['ga'] else x['b'])
        else: que.append(x)
    pend=que; r['d']=elo[r['a']]-elo[r['b']]; r['pm']=medio(r,t); r['nh']=min(NJ[r['a']],NJ[r['b']]); r['ja'],r['jb']=enc(RJ[r['a']],40,40),enc(RJ[r['b']],40,40)
    z=enc(RP[k],6,8); r['rp']=None if z is None else z*(1 if r['a']==k[0] else -1); u=UC.get(k); r['uc']=u[1] if u and r['t']-u[0]<43200 else None; pend.append(r)
A=[r for r in L if r['pm'] is not None and r['nh']>=10 and eA(r['t'])==0]; X=np.array([[lg(r['pm']),r['d']] for r in A]); Y=np.array([r['ga'] for r in A]); w=minimize(lambda w:np.mean(np.log1p(np.exp(-(2*Y-1)*(X@w)))),[1,0]).x; print('partidos',len(L),'pesos precio/Elo',w.round(2))
RES=[]
def P(nom,f,ep=eA,esp=1,mn=60):
    E=[[],[],[]]
    for i,r in enumerate(L):
        e=ep(r['t'])
        if e is None: continue
        x=f(r)
        if not x: continue
        y=compra(r,x[0],x[1],esp)
        if y: E[e].append((*y,x[1],i,x[0]))
    R=[resumen([b[:4] for b in E[k]]) for k in(0,1)]; ps=all(x[0]>=mn and x[1]>0 and x[2]>=1 for x in R); RES.append((nom,R,ps,E,f,ep))
    print(f'{nom:52s}',' | '.join(f'n {x[0]:4d} {x[1]:+6.1f}% z{x[2]:+5.2f} p{x[3]:.2f}' for x in R),'<<< PASA' if ps else '')
if __name__=='__main__' or True:
    T=lambda r:r['t']-360; PR=lambda n,g:P(n,lambda r:(g(r),T(r)) if g(r) else None,eA,5)
    fav=lambda r:None if r['pm'] is None else 'a' if r['pm']>=.5 else 'b'
    for lo,hi in((.5,.55),(.55,.65),(.65,1.01)):
        g=lambda r:fav(r) if r['pm'] is not None and lo<=max(r['pm'],1-r['pm'])<hi else None; PR(f'favorito {lo}-{hi}',g); PR(f'no favorito (fav. {lo}-{hi})',lambda r:op[g(r)] if g(r) else None)
    PR('local',lambda r:'a'); PR('visitante',lambda r:'b')
    ind=lambda a,b,u:None if a is None or b is None else 'a' if a-b>=u else 'b' if b-a>=u else None
    for u in(.04,.07): PR(f'índice de jugador ≥ {u}',lambda r:ind(r['ja'],r['jb'],u))
    PR('índice de pareja ≥ .08',lambda r:None if r['rp'] is None or abs(r['rp'])<.08 else 'a' if r['rp']>0 else 'b')
    PR('cruce repetido: ganador del anterior',lambda r:None if not r['uc'] else 'a' if r['uc']==r['a'] else 'b'); PR('cruce repetido: perdedor del anterior',lambda r:None if not r['uc'] else 'b' if r['uc']==r['a'] else 'a')
    for u in(.03,.05):
        def g(r):
            if r['pm'] is None or r['nh']<10: return None
            m=1/(1+math.exp(-(w[0]*lg(r['pm'])+w[1]*r['d'])))
            for s in AB:
                x=q(r['v'+s],T(r))
                if x and (m if s=='a' else 1-m)-x[1]>=u: return s
        PR(f'Elo+precio ≥ {u}',g)
    print('-- marcador (grupo B)')
    for r in L: r['ph']=medio(r,r['hora']-120) if r['hora'] else None
    def lid(r,k,lo,hi):
        if not r['hora'] or len(r['hq'])<4 or r['ph'] is None: return None
        d=sum(r['hq'][:k])-sum(r['aq'][:k]); x=medio(r,r['hora']+60*TQ[k])
        return None if x is None or not lo<=abs(d)<=hi or (x-r['ph'])*d<=0 else 'a' if d>0 else 'b'
    for k,lo,hi in((1,6,99),(2,1,7),(2,8,99),(3,1,7),(3,8,99)):
        g=lambda r:lid(r,k,lo,hi); nn=f'{("Q1","descanso","Q3")[k-1]} gana por {lo}-{hi}'; P(nn+' → a favor',lambda r:(g(r),r['hora']+60*TQ[k]) if g(r) else None,eB,1,30); P(nn+' → en contra',lambda r:(op[g(r)],r['hora']+60*TQ[k]) if g(r) else None,eB,1,30)
    em=lambda r:None if not r['hora'] or len(r['hq'])<4 or r['ph'] is None or sum(r['hq'][:2])!=sum(r['aq'][:2]) else 'a' if r['ph']>=.5 else 'b'
    P('empatados al descanso → favorito previo',lambda r:(em(r),r['hora']+60*TQ[2]) if em(r) else None,eB,1,30); P('empatados al descanso → no favorito',lambda r:(op[em(r)],r['hora']+60*TQ[2]) if em(r) else None,eB,1,30)
    print('-- anotación (grupo A)')
    def salto(r,u):
        v0=None
        for m in range(-20,36):
            t=r['t']+60*m; x,y=q(r['va'],t),q(r['vb'],t); ok=x and y and x[1]-x[0]<=.1001 and y[1]-y[0]<=.1001; v1=((x[0]+x[1])/2,(y[0]+y[1])/2) if ok else None
            if v0 and v1:
                da,db=v1[0]-v0[0],v1[1]-v0[1]
                for s,g,h in(('a',da,db),('b',db,da)):
                    if g>=u and h<=-u:
                        v=r['v'+s]; j=np.searchsorted(v[:,0],t+.5)-1
                        if abs(v[j,0]-t)<1 and v[j,6]>0: return s,t
            v0=v1
    for u in(.12,.20):
        S_={id(r):salto(r,u) for r in L}
        for lag in(0,1):
            P(f'salto ≥ {u}, {lag+1} vela(s) después → el que anota',lambda r:(S_[id(r)][0],S_[id(r)][1]+60*lag) if S_[id(r)] else None); P(f'salto ≥ {u}, {lag+1} vela(s) después → el que encaja',lambda r:(op[S_[id(r)][0]],S_[id(r)][1]+60*lag) if S_[id(r)] else None)
    print('-- final (grupo B)')
    def fi(r,f):
        if not r['hora']: return None
        x=medio(r,r['hora']+60*TQ[3]); s=f(r,x) if x is not None else None; return (s,r['hora']+60*TQ[3]) if s else None
    for u in(.8,.9): P(f'min 16: por encima de {u} → él',lambda r:fi(r,lambda r,x:'a' if x>=u else 'b' if x<=1-u else None),eB,1,30)
    P('min 16: igualado .40-.60 → favorito previo',lambda r:fi(r,lambda r,x:None if not .4<=x<=.6 or r['ph'] is None else 'a' if r['ph']>=.5 else 'b'),eB,1,30)
    ps=[x for x in RES if x[2]]; print('variantes',len(RES),'pasan',[x[0] for x in ps])
    if 'ABRE' in sys.argv:
        for x in ps:
            b=x[3][2]; s=resumen([y[:4] for y in b]); print('CIEGO',x[0],[round(float(z),2) for z in s],'APRUEBA' if s[0]>=100 and s[1]>=3 and s[2]>=2 else 'NO APRUEBA','gana %.3f'%np.mean([y[0]+y[1] for y in b]))
