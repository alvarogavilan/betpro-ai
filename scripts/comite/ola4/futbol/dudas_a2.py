import sys;sys.path.insert(0,'/home/user/ag_datos/ola4/futbol')
from comun import *
from scipy.stats import poisson
n=pd.read_pickle(O+'n.pkl');bad=(n.l.abs()>3.5)|((n.l*4).round(4)%1!=0);n=n[~bad&(n.f>='2019-07-01')]
L=[]
for s in('hH','hA','O','U'):
    x=n[['div','f','h','tam','m','g','l','lc','lamc','Sc','jvcO']].copy();x['s']=s;x['q']=n['b'+s];x['ju']=n['jv'+s];x['mg']=n['jb'+s];x['pj']=n['jp'+s];x['jb']=n['jb'+s]
    sg=1 if s=='hH' else -1;x['r']=ah(sg*n.m,sg*n.l,x.q) if s[0]=='h' else np.where((n.g>2.5)==(s=='O'),x.q-1,-1.);L.append(x)
Y=pd.concat(L,ignore_index=True);Y=Y[Y.mg.notna()&Y.q.between(1.1,7)&Y.ju.notna()];Y['ev']=Y.q*Y.ju-1
K=np.arange(13)
def esp(r):
    if r.s in 'OU':p=r.jvcO if r.s=='O' else 1-r.jvcO;return p*r.q-1
    a,b=max((r.lamc+r.Sc)/2,.1),max((r.lamc-r.Sc)/2,.1);P=np.outer(poisson.pmf(K,a),poisson.pmf(K,b));m=K[:,None]-K[None,:];sg=1 if r.s=='hH' else -1
    return (P*ah(sg*m.ravel(),np.full(169,sg*r.l),np.full(169,r.q)).reshape(13,13)).sum()/P.sum()
m=Y[Y.tam=='modestas'];a=m[m.ev>=0].copy();a['cl']=a.apply(esp,axis=1)
c=m.sample(3000,random_state=1).copy();c['cl']=c.apply(esp,axis=1);print('control: esperado al cierre en apuestas al azar',round(100*c.cl.mean(),2))
def w(t,x,col='r'):r=est(x.f,x[col]);print(f'{t:45s} n{r[0]:6d} {100*r[1]:+6.1f}% z{r[2]:+5.2f}')
w('1. A2 modestas, ganancia',a);w('   esperada con el cierre',a[a.cl.notna()],'cl')
for s in('hH','hA','O','U'):w('   '+s,a[a.s==s]);w('   '+s+' esperada cierre',a[(a.s==s)&a.cl.notna()],'cl')
print('2. escalera')
for t in('modestas','pequeñas','segundas','grandes'):
    for lo,hi in((-.03,-.02),(-.02,-.01),(-.01,0),(0,.01),(.01,.02),(.02,.5)):w(f'   {t} EV {lo}..{hi}',Y[(Y.tam==t)&(Y.ev>=lo)&(Y.ev<hi)])
print('3.');d=(a.jb/a.pj-1).abs();w('   sin Pinnacle',a[a.pj.isna()]);w('   Bet365 a <=10% de Pinnacle',a[d<=.1]);w('   a >10%',a[d>.1])
a['y']=a.f.dt.year;print({k:(len(v),round(100*v.r.mean(),1)) for k,v in a.groupby('y')})
print('4. 2003-05');d=pd.read_pickle(O+'fd.pkl');d=d[d.f<'2005-07-01'].reset_index(drop=True);T=pd.read_pickle(O+'n.pkl').drop_duplicates('div').set_index('div').tam
L=[]
for s,sg in(('H',1),('A',-1)):
    oo=[]
    for b in('GB','LB'):
        h,aa=potencia(d[b+'AHH'],d[b+'AHA']);j=pd.Series(h if s=='H' else aa);oo.append(j.where(d[b+'AH']==d.B365AH))
    j=pd.concat(oo,axis=1).mean(axis=1);bh,_=potencia(d.B365AHH,d.B365AHA);q=d['B365AH'+s].astype(float);mm=sg*(d.FTHG-d.FTAG).astype(float)
    L.append(pd.DataFrame({'f':d.f,'div':d.Div,'q':q,'ev':q*j-1,'ok':np.isfinite(bh),'r':ah(mm,sg*d.B365AH,q),'s':s}))
for s in('O','U'):
    x='>2.5' if s=='O' else '<2.5';h,u=potencia(d['GB>2.5'],d['GB<2.5']);bh,_=potencia(d['B365>2.5'],d['B365<2.5']);q=d['B365'+x].astype(float)
    L.append(pd.DataFrame({'f':d.f,'div':d.Div,'q':q,'ev':q*(h if s=='O' else u)-1,'ok':np.isfinite(bh),'r':np.where(((d.FTHG+d.FTAG)>2.5)==(s=='O'),q-1,-1.),'s':s}))
Z=pd.concat(L);Z=Z[Z.ok&Z.ev.notna()&Z.r.notna()];Z['tam']=Z['div'].map(T);w('   todo',Z)
for t in('modestas',None):
    z=Z if t is None else Z[Z.tam==t]
    for lo,hi in((-.04,-.02),(-.02,0),(0,.5)):w(f'   {t or "todas"} EV {lo}..{hi}',z[(z.ev>=lo)&(z.ev<hi)])
