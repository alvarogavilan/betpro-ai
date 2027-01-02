# Uso: estudio.py [fase1|ciego]   ciego solo calcula lo que pasó (lista en pasan.json)
import sys,json,collections,itertools,numpy as np,pandas as pd
MODO=sys.argv[1]; D=pd.read_pickle('D.pkl'); N=len(D); D['refs']=[r if isinstance(r,list) else [] for r in D.refs]
D['ep']=np.select([D.temp==2008,D.temp<=2015,D.temp<=2020],[0,1,2],3); dia=((D.fecha-pd.Timestamp('2000-01-01')).dt.days).values; refs=list(D.refs); tr=(D.temp<=2015).values
ini=np.flatnonzero(np.r_[True,dia[1:]!=dia[:-1]]); fin=np.r_[ini[1:],N]
def u2(x,qa,qb): # x>0 gana a; devuelve (a,b)
    x=np.asarray(x,float); a=np.where(x>0,qa-1,np.where(x<0,-1,0.)); b=np.where(x<0,qb-1,np.where(x>0,-1,0.)); return np.where(np.isnan(x),np.nan,a),np.where(np.isnan(x),np.nan,b)
def recta(y):
    X=np.c_[np.ones(N),D.to,D.sp,D.sp.abs()]; m=tr&~np.isnan(y)&~np.isnan(X).any(1); b=np.linalg.lstsq(X[m],y[m],rcond=None)[0]; return np.round(2*(X@b))/2
U={}; sp=D.sp.values; dif=(D.ph-D.pa).values
U['Más'],U['Menos']=u2(D.pts-D.to,D.qo,D.qu); U['Local'],U['Visit']=u2(dif+sp,D.qh,D.qa)
f=np.where(sp==0,np.nan,np.where(sp<0,dif+sp,-(dif+sp))); U['Fav'],U['NoFav']=u2(f,np.where(sp<0,D.qh,D.qa),np.where(sp<0,D.qa,D.qh))
K=1.909; p1=(D.h1+D.a1).values; d1=(D.h1-D.a1).values
U['2H Más'],U['2H Menos']=u2(D.pts-p1-D.to2,K,K); U['2H Local'],U['2H Visit']=u2(dif-d1+D.sp2,K,K)
U['1H Más'],U['1H Menos']=u2(p1-recta(p1),K,K); U['1H Local'],U['1H Visit']=u2(d1-recta(d1),K,K)
U['Loc Más'],U['Loc Menos']=u2(D.ph-recta(D.ph.values),K,K); U['Vis Más'],U['Vis Menos']=u2(D.pa-recta(D.pa.values),K,K)
def paseo(val,solojefe=False,nmin=60,k=10,pares=False,estad=False,mask=None,minglobal=0):
    """por partido: cuántos del trío están en la lista (suma), reciente, 'seguros' a favor y en contra; todo con días anteriores"""
    M={}; o=np.zeros((N,4)); hay=np.zeros(N,bool); tot=0
    for i,j in zip(ini,fin):
        d=dia[i]; E=[(r,m) for r,m in M.items() if m[1]>=nmin and d-m[4]<=300]
        if len(E)>=k and tot>=minglobal or pares:
            T=set() if pares else {r for r,_ in sorted(E,key=lambda z:-(z[1][0]/z[1][1] if estad else z[1][0]))[:k]}
            Re=set() if pares or estad else {r for r,_ in sorted(E,key=lambda z:-z[1][2])[:k]}
            t={r:m[3]/m[1]**.5 for r,m in E}; 
            for g in range(i,j):
                q=ent(g,solojefe,pares); hay[g]=True; o[g]=[sum(x in T for x in q),sum(x in Re for x in q),sum(t.get(x,0)>=1.5 for x in q),sum(t.get(x,0)<=-1.5 for x in q)]
        for g in range(i,j):
            v=val[g]
            if v!=v or (mask is not None and not mask[g]): continue
            tot+=1
            for x in ent(g,solojefe,pares):
                m=M.setdefault(x,[0.,0,0.,0.,d]); m[2]=m[2]*.5**((d-m[4])/365)+v; m[0]+=v; m[1]+=1; m[3]+=np.sign(v); m[4]=d
    return o,hay
def ent(g,jefe,pares):
    r=refs[g]
    if pares: return [tuple(sorted(c)) for c in itertools.combinations(r,2)]
    return r[:1] if jefe else r
V=[]  # (familia, nombre, mercado, máscara)
L={m:paseo(U[m]) for m in U}
con=lambda m,c:L[m][1]&c
OP={'Menos':'Más','Más':'Menos','Local':'Visit','Visit':'Local','Fav':'NoFav','NoFav':'Fav'}
J={m:paseo(U[m],solojefe=True,nmin=40,k=5)[0][:,0]>=1 for m in('Menos','Más','Local','Visit')}
P={m:paseo(U[m],pares=True,nmin=15)[0] for m in('Menos','Más','Local','Visit')}
ge=lambda m,n:L[m][0][:,0]>=n
for m in('Menos','Más'):
    V+=[('A','lista ≥1',m,ge(m,1)),('A','lista ≥2',m,ge(m,2)),('A','lista ≥1 y 0 contrarios',m,ge(m,1)&~ge(OP[m],1)),('A','lista reciente ≥1',m,L[m][0][:,1]>=1),('A','seguro ≥1, 0 contrarios',m,(L[m][0][:,2]>=1)&(L[OP[m]][0][:,2]==0)),('A','jefe',m,J[m])]
# regla B1 (trios.py) + lista
def rasgos(KR=20.,LAM=.98,KE=6.):
    F=[(D.fta_h+D.fta_a).values,(D.fou_h+D.fou_a).values]; F=[np.where(x>0,x,np.nan) for x in F]; ref={};eq={};lg={}; X=np.full((N,10),np.nan); T=D.temp.values;h=D.h.values;a=D.a.values;to=D.to.values
    for i,j in zip(ini,fin):
        for r in range(i,j):
            rr=refs[r]
            if len(rr)<2 or min(ref.get(x,np.zeros(8))[1] for x in rr)<15 or sp[r]!=sp[r]: continue
            A=[ref[x] for x in rr]; rec=[sum(b[4*q+2]/(b[4*q+3]+KR) for b in A) for q in(0,1)]; car=[sum(b[4*q]/(b[4*q+1]+KR) for b in A) for q in(0,1)]
            Q=[eq.get((T[r],e),np.zeros(4)) for e in(h[r],a[r])]; e_=[sum(c[2*q]/(c[2*q+1]+KE) for c in Q) for q in(0,1)]; X[r]=[*rec,*car,*e_,to[r],abs(sp[r]),rec[0]*e_[0],rec[1]*e_[1]]
        for r in range(i,j):
            for q in(0,1):
                v=F[q][r]; l=lg.get((T[r],q))
                if v!=v or not l: continue
                x=v-l[0]/l[1]
                for s in refs[r]: b=ref.setdefault(s,np.zeros(8)); b[4*q]+=x;b[4*q+1]+=1;b[4*q+2]=b[4*q+2]*LAM+x;b[4*q+3]=b[4*q+3]*LAM+1
                for e in(h[r],a[r]): c=eq.setdefault((T[r],e),np.zeros(4)); c[2*q]+=x;c[2*q+1]+=1
        for r in range(i,j):
            for q in(0,1):
                if F[q][r]==F[q][r]: l=lg.setdefault((T[r],q),[0,0]); l[0]+=F[q][r]; l[1]+=1
    return X
X=rasgos(); z=(D.pts-D.to).clip(-45,45).values; ok=~np.isnan(X).any(1)&~np.isnan(z); e=ok&tr; T=D.temp.values
def fit(m,l=200.):
    Z=X[m];mu,sd=Z.mean(0),Z.std(0);y=z[m];Z=(Z-mu)/sd;b=np.linalg.solve(Z.T@Z+l*np.eye(10),Z.T@(y-y.mean()));return lambda q:y.mean()+((X[q]-mu)/sd)@b
p=np.full(N,np.nan)
for t in np.unique(T[e]): m=e&(T==t); p[m]=fit(e&(T!=t))(m)
m=ok&~tr; p[m]=fit(e)(m)
for m,s in(('Menos',p<=np.nanquantile(p[e],.2)),('Más',p>=np.nanquantile(p[e],.8))):
    o,hay=paseo(U[m],nmin=1,mask=s,minglobal=300); V.append(('A','regla del trío 20% + lista ≥1',m,s&hay&(o[:,0]>=1)))
    SINL=globals().setdefault('SINL',{}); SINL[m]=(s&hay&(o[:,0]==0),s)
for m in('Local','Visit'): V+=[('B','lista ≥1',m,ge(m,1)),('B','lista ≥2',m,ge(m,2)),('B','seguro ≥1, 0 contrarios',m,(L[m][0][:,2]>=1)&(L[OP[m]][0][:,2]==0)),('B','jefe',m,J[m])]
for m in('Fav','NoFav'): V+=[('C','lista ≥1',m,ge(m,1)),('C','lista ≥2',m,ge(m,2)),('C','seguro ≥1, 0 contrarios',m,(L[m][0][:,2]>=1)&(L[OP[m]][0][:,2]==0))]
for m in('2H Menos','2H Más'): V+=[('D','lista ≥1',m,ge(m,1)),('D','lista ≥2',m,ge(m,2))]
for m in('2H Local','2H Visit'): V.append(('D','lista ≥2',m,ge(m,2)))
for m in('1H Menos','1H Más','1H Local','1H Visit'): V.append(('E*','lista ≥2',m,ge(m,2)))
for m in('Loc Menos','Loc Más','Vis Menos','Vis Más'): V.append(('F*','lista ≥2',m,ge(m,2)))
# G: tiros libres
ft=(D.fta_h+D.fta_a).where(lambda x:x>0).values; lg={};rs=np.full(N,np.nan);eq={};ah=np.zeros(N,bool);aa=np.zeros(N,bool)
for i,j in zip(ini,fin):
    t=T[i]; c={k[1]:v[0]/v[1] for k,v in eq.items() if k[0]==t and v[1]>=10}; cor=np.quantile(list(c.values()),2/3) if len(c)>=20 else 1e9
    for g in range(i,j):
        ah[g]=c.get(D.h.values[g],0)>=cor; aa[g]=c.get(D.a.values[g],0)>=cor
        if t in lg and lg[t][1]>=30 and ft[g]==ft[g]: rs[g]=ft[g]-lg[t][0]/lg[t][1]
    for g in range(i,j):
        if ft[g]!=ft[g]: continue
        l=lg.setdefault(t,[0,0]); l[0]+=ft[g]; l[1]+=1
        for k,v in((D.h.values[g],D.fta_h.values[g]),(D.a.values[g],D.fta_a.values[g])): q=eq.setdefault((t,k),[0,0]); q[0]+=v; q[1]+=1
al=paseo(rs,estad=True)[0][:,0]; ba=paseo(-rs,estad=True)[0][:,0]; uno=ah^aa
U['FavTL']=np.where(ah,U['Local'],U['Visit']); U['ContraTL']=np.where(ah,U['Visit'],U['Local'])
V+=[('G','≥2 árbitros de muchos TL, 2 equipos de TL','Más',(al>=2)&ah&aa),('G','≥2 árbitros de pocos TL, ≥1 equipo de TL','Menos',(ba>=2)&(ah|aa)),('G','≥1 de muchos TL, 1 equipo de TL: a favor','FavTL',(al>=1)&(ba==0)&uno),('G','≥1 de pocos TL, 1 equipo de TL: en contra','ContraTL',(ba>=1)&(al==0)&uno)]
for m in('Menos','Más','Local','Visit'): V.append(('H','algún par seguro',m,P[m][:,2]>=1))
for m in('Menos','Más','Local','Visit','Fav','NoFav'): V.append(('I','playoffs, lista ≥1',m,ge(m,1)&(D.tipo==3).values))
def r(u,s):
    s=s&~np.isnan(u); n=s.sum()
    if n<5: return n,0,0,0
    x=u[s]; g=pd.DataFrame(dict(d=dia[s],x=x)).groupby('d').x.agg(['sum','size']); return n,100*(x>0).sum()/max(1,(x!=0).sum()),100*x.mean(),x.sum()/np.sqrt(((g['sum']-x.mean()*g['size'])**2).sum())
tx=lambda a:f'n {a[0]:5d} {a[1]:4.1f}% {a[2]:+5.1f}% z {a[3]:+.2f}'
ep=D.ep.values
if __name__=='__main__':
    if MODO=='fase1':
        pas=[]; print(len(V),'variantes')
        print('base sin elegir:',{m:tuple(round(r(U[m],ep==k)[2],1) for k in(1,2)) for m in U})
        for i,(a,n,m,s) in enumerate(V):
            x=[r(U[m],s&(ep==k)) for k in(1,2)]; ps=all(y[0]>=100 and y[2]>0 and y[3]>=1 for y in x); pas+=[i]*ps; print(f'{a:2s} {n:44s} {m:9s}| {tx(x[0])} | {tx(x[1])}'+('  <<< PASA' if ps else ''))
        for m in SINL: print('   (info) regla del trío 20 %',m,'sin lista',[tx(r(U[m],SINL[m][0]&(ep==k))) for k in(1,2)],'entera',[tx(r(U[m],SINL[m][1]&(ep==k))) for k in(1,2)])
        json.dump(pas,open('pasan.json','w')); print('pasan',pas)
    elif MODO=='ciego':
        for i in json.load(open('pasan.json')):
            a,n,m,s=V[i]; print(a,n,m,'| CIEGO',tx(r(U[m],s&(ep==3)))); print('   ',{t:tx(r(U[m],s&(T==t))) for t in range(2021,2028)})
