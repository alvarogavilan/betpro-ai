import sys;sys.path.insert(0,'/home/user/ag_datos/ola4/futbol')
from comun import *
n=pd.read_pickle(O+'n.pkl');bad=(n.l.abs()>3.5)|((n.l*4).round(4)%1!=0);n.loc[bad,['l','S','bhH','bhA','vhH','vhA','jvhH','jvhA','jbhH','jbhA']]=np.nan
n['dia']=np.where(n.f.dt.dayofweek.isin([1,2,3]),'martes-jueves','viernes-lunes')
G={'H':n.m>0,'D':n.m==0,'A':n.m<0}
def apila(cols):  # 1X2 previa Bet365
    L=[]
    for s in 'HDA':
        x=n[['div','f','h','a','tam','dia','temp']].copy();x['s']=s;x['q']=n['b'+s];x['ju']=n['jv'+s];x['jc']=n['jvc'+s].fillna(n['jpc'+s]);x['o']=n['o'+s];x['no']=n['no'+s];x['r']=np.where(G[s],x.q-1,-1.);x['mg']=n.jbH;L.append(x)
    return pd.concat(L,ignore_index=True)
X=apila(0);X=X[X.mg.notna()&X.q.between(1.1,7)&X.ju.notna()];X['ev']=X.q*X.ju-1
def ex(y):return dict(div=y['div'],h=y.h,s=y.s,q=y.q,cl=y.q*y.jc-1)
print('== A1');a=X[X.ev>=.01]
for c in('grandes','segundas','pequeñas','modestas'):y=a[a.tam==c];prueba('A1 1X2 EV>=1% '+c,'F1',y.f,y.r,ex(y))
for c in('viernes-lunes','martes-jueves'):y=a[a.dia==c];prueba('A1 1X2 EV>=1% '+c,'F1',y.f,y.r,ex(y))
for lo,hi in((1.1,2),(2,3.5),(3.5,7.001)):y=a[(a.q>=lo)&(a.q<hi)];prueba(f'A1 1X2 EV>=1% cuota {lo}-{hi}','F1',y.f,y.r,ex(y))
print('== A2');L=[]
for s,w,r in(('O','lam',np.where(n.g>2.5,n.bO-1,-1.)),('U','lam',np.where(n.g<2.5,n.bU-1,-1.)),('hH','l',ah(n.m,n.l,n.bhH)),('hA','l',ah(-n.m,-n.l,n.bhA))):
    x=n[['div','f','h','tam','dia']].copy();x['s']=s;x['q']=n['b'+s];x['ju']=n['jv'+s];x['r']=r;x['mg']=n['jb'+s]
    x['jc']=n['jvc'+s] if s in 'OU' else n['jvc'+s].where(n.lc==n.l);L.append(x)
Y=pd.concat(L,ignore_index=True);Y=Y[Y.mg.notna()&Y.q.between(1.1,7)];Y['ev']=Y.q*Y.ju-1;y0=Y[Y.ev>=0]
for c in('grandes','segundas','pequeñas','modestas'):y=y0[y0.tam==c];prueba('A2 goles+hcp EV>=0 '+c,'F3',y.f,y.r,ex(y))
for c in('viernes-lunes','martes-jueves'):y=y0[y0.dia==c];prueba('A2 goles+hcp EV>=0 '+c,'F3',y.f,y.r,ex(y))
print('== A3/A4');a=X[(X.no>=4)&(X.q>=1.02*X.o)];prueba('A3 1X2 Bet365 >=2% sobre todas','F1',a.f,a.r,ex(a))
for c in('grandes','segundas','pequeñas','modestas'):y=a[a.tam==c];prueba('A3 '+c,'F1',y.f,y.r,ex(y))
y=a[a.q<2];prueba('A4 A3 en cuota<2','F1',y.f,y.r,ex(y))
print('== B1')
ok=n.jbH.notna()&n.jbhH.notna()
def dos(nom,w,LL):
    b=[]
    for m,q,r in LL:
        k=ok&m;b.append(pd.DataFrame({'f':n.f[k],'r':np.asarray(r)[k],'q':q[k],'h':n.h[k],'div':n['div'][k]}))
    b=pd.concat(b);b=b[b.q.between(1.1,7)];prueba(nom,'F3',b.f,b.r,{c:b[c] for c in('q','h','div')})
H5,A5,Z=n.l==-.5,n.l==.5,n.l==0
rH,rA=np.where(G['H'],n.bH-1,-1.),np.where(G['A'],n.bA-1,-1.)
dos('B1a -0,5: 1X2 >= hcp -> 1X2','F3',[(H5&(n.bH>=n.bhH),n.bH,rH),(A5&(n.bA>=n.bhA),n.bA,rA)])
dos('B1b -0,5: hcp >= 1X2x1,05 -> hcp','F3',[(H5&(n.bhH>=1.05*n.bH),n.bhH,ah(n.m,n.l,n.bhH)),(A5&(n.bhA>=1.05*n.bA),n.bhA,ah(-n.m,-n.l,n.bhA))])
nH,nA=n.bH*(1-1/n.bD),n.bA*(1-1/n.bD)
dos('B1c 0: sin empate(1X2) >= hcp -> 1X2','F3',[(Z&(nH>=n.bhH),nH,np.where(n.m>0,nH-1,np.where(n.m==0,0,-1.))),(Z&(nA>=n.bhA),nA,np.where(n.m<0,nA-1,np.where(n.m==0,0,-1.)))])
dos('B1d 0: hcp >= sin empate x1,05 -> hcp','F3',[(Z&(n.bhH>=1.05*nH),n.bhH,ah(n.m,n.l,n.bhH)),(Z&(n.bhA>=1.05*nA),n.bhA,ah(-n.m,-n.l,n.bhA))])
print('== B2 consenso')
from scipy.optimize import minimize
lg=lambda p:np.log(np.clip(p,.005,.995)/(1-np.clip(p,.005,.995)))
def fit(A,y,l2=20.):
    mu,sd=A.mean(0),A.std(0)+1e-9;B=np.c_[np.ones(len(A)),(A-mu)/sd]
    def fo(w):
        z=B@w;return np.logaddexp(0,z).sum()-(y*z).sum()+l2/2*(w[1:]**2).sum(),B.T@(1/(1+np.exp(-z))-y)+l2*np.r_[0,w[1:]]
    w=minimize(fo,np.zeros(B.shape[1]),jac=True,method='L-BFGS-B').x
    return lambda C:1/(1+np.exp(-np.c_[np.ones(len(C)),(C-mu)/sd]@w))
for s in 'HDA':
    for p in 'vbp':n['L'+p+s]=lg(n['j'+p+s])
n['LvO'],n['LbO'],n['LpO']=lg(n.jvO),lg(n.jbO),lg(n.jpO);n['Lvh'],n['Lbh'],n['Lph']=lg(n.jvhH),lg(n.jbhH),lg(n.jphH)
base=['LvH','LvD','LvA','LbH','LbD','LbA','S','lam','LvO']
res={.02:[],.05:[]}
for s in 'HDA':
    C=base+(['LpH','LpD','LpA'] if 1 else []);k=n[C+['b'+s]].notna().all(axis=1)&(n.f>='2012-07-01');t=k&(n.f<FASES['F1'][0])
    f=fit(n.loc[t,C].values,G[s][t].values.astype(float));z=n[k];p=f(z[C].values);ev=p*z['b'+s]-1
    for u in res:m=(ev>=u)&z['b'+s].between(1.1,7);w=z[m];res[u].append(pd.DataFrame({'f':w.f,'r':np.where(G[s][w.index],w['b'+s]-1,-1.),'q':w['b'+s],'s':s,'h':w.h,'div':w['div'],'cl':w['b'+s]*w['jvc'+s].fillna(w['jpc'+s])-1}))
for u in res:b=pd.concat(res[u]);prueba(f'B2 consenso 1X2 EV>={u}','F1',b.f,b.r,{c:b[c] for c in('q','s','h','div','cl')})
# goles
C=base+['LbO','LpO','Lvh','Lbh'];k=n[C+['bO','bU']].notna().all(axis=1);t=k&(n.f<FASES['F3'][0]);f=fit(n.loc[t,C].values,(n.g[t]>2.5).values.astype(float));z=n[k];p=f(z[C].values)
for u in(.02,.05):
    b=pd.concat([pd.DataFrame({'f':z.f,'r':np.where((z.g>2.5)==(s=='O'),z['b'+s]-1,-1.),'q':z['b'+s],'s':s,'h':z.h,'div':z['div'],'cl':z['b'+s]*z['jvc'+s]-1})[(pp*z['b'+s]-1>=u)] for s,pp in(('O',p),('U',1-p))]);prueba(f'B2 consenso goles EV>={u}','F3',b.f,b.r,{c:b[c] for c in('q','s','h','div','cl')})
# hándicap: cubre (peso = parte no devuelta)
C=base+['LbO','Lvh','Lbh','Lph'];r1=ah(n.m,n.l,np.full(len(n),2.));k=n[C+['bhH','bhA','l']].notna().all(axis=1);t=k&(n.f<FASES['F3'][0])&(r1!=0)
f=fit(n.loc[t,C].values,(1+r1[t])/2);z=n[k];p=f(z[C].values)
for u in(.02,.05):
    b=pd.concat([pd.DataFrame({'f':z.f,'r':ah(z.m,z.l,z.bhH) if s=='H' else ah(-z.m,-z.l,z.bhA),'q':z['bh'+s],'s':s,'h':z.h,'div':z['div']})[(pp*z['bh'+s]-1>=u).values] for s,pp in(('H',p),('A',1-p))]);prueba(f'B2 consenso hándicap EV>={u}','F3',b.f,b.r,{c:b[c] for c in('q','s','h','div')})
print('== B3')
q=lambda c:n['b'+c].fillna(n['v'+c]) if c not in('hH','hA','O','U') else n['b'+c].fillna(n['v'+c])
k=(n.l.abs()>=1.5)&(n.lam<=2.7);r=np.where(n.l<0,ah(-n.m,-n.l,q('hA')),ah(n.m,n.l,q('hH')));prueba('B3 FD favorito grande y total corto -> débil hcp','F2',n.f[k],r[k],{'h':n.h[k],'div':n['div'][k]})
k=(n.l.abs()<=.25)&(n.lam>=3.2)&n.bD.notna();prueba('B3 FD igualado y total alto -> empate','F1',n.f[k],np.where(n.m==0,n.bD-1,-1.)[k],{'h':n.h[k],'div':n['div'][k]})
print('== E');L=[]
for s in 'HDA':
    k=(n['b'+s]==n['bc'+s])&(n['jvc'+s]>=1.04*n['jv'+s])&n['bc'+s].between(1.1,7);L.append(pd.DataFrame({'f':n.f,'r':np.where(G[s],n['bc'+s]-1,-1.),'q':n['bc'+s],'h':n.h,'div':n['div']})[k])
b=pd.concat(L);prueba('E 1X2 parada','F3',b.f,b.r,{c:b[c] for c in('q','h','div')});L=[]
for s in 'OU':
    k=(n['b'+s]==n['bc'+s])&(n['jvc'+s]>=1.04*n['jv'+s]);L.append(pd.DataFrame({'f':n.f,'r':np.where((n.g>2.5)==(s=='O'),n['bc'+s]-1,-1.),'q':n['bc'+s],'h':n.h,'div':n['div']})[k])
b=pd.concat(L);prueba('E goles parada','F3',b.f,b.r,{c:b[c] for c in('q','h','div')});L=[]
for s,sg in(('hH',1),('hA',-1)):
    k=(n.l==n.lc)&(n['b'+s]==n['bc'+s])&(n['jvc'+s]>=1.04*n['jv'+s]);L.append(pd.DataFrame({'f':n.f,'r':ah(sg*n.m,sg*n.l,n['bc'+s]),'q':n['bc'+s],'h':n.h,'div':n['div']})[k])
b=pd.concat(L);prueba('E hándicap parada','F3',b.f,b.r,{c:b[c] for c in('q','h','div')})
cierra('ab')
