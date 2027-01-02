import json,gzip,pickle,re,numpy as np,pandas as pd,collections
from scipy.stats import poisson; from scipy.optimize import minimize_scalar
P,Q=pickle.load(open('dat/P.pkl','rb')); S=pd.read_pickle('dat/S.pkl')
# parte de la 1.ª mitad por liga: marcadores ESPN de remates (vivo__) antes de junio 2026
import glob
A=collections.defaultdict(lambda:[0,0,0]); vis=set()
for f in glob.glob('dat/vivo__*'):
    for l in gzip.open(f,'rt'):
        if not l.strip(): continue
        r=json.loads(l)
        if r['id'] in vis or r['fecha'][:10]>='2026-06-01': continue
        vis.add(r['id']); g=[e for e in r['ev'] if e[1] in('G','GA','PEN') ]; k=(r.get('gl')or 0)+(r.get('gv')or 0); g=[e for e in r['ev'] if e[1]=='G'] if sum(e[1]=='G' for e in r['ev'])==k else [e for e in r['ev'] if e[1] in('G','GA')]
        if len(g)!=k or not k: continue
        a=A[r['liga']]; a[0]+=sum((e[3] if len(e)>3 else (1 if e[0]<=45.2 else 2))==1 for e in g); a[1]+=k; a[2]+=1
t=[sum(a[i] for a in A.values()) for i in(0,1,2)]; m=t[0]/t[1]; sh={l:(a[0]+m*800)/(a[1]+800) for l,a in A.items()}; print('media',round(m,4),t[2],'extremos',sorted((round(v,3),k,A[k][2]) for k,v in sh.items() if A[k][2]>300)[:4],sorted((round(v,3),k,A[k][2]) for k,v in sh.items() if A[k][2]>300)[-4:])
W=Q.pivot_table(index='pid',columns=['c','L','s'],values='p',aggfunc='last'); I=Q.drop_duplicates('pid').set_index('pid')
def lam(r):
    o=[]
    for L in(1.5,2.5,3.5):
        a,b=r.get(('ft',L,'o')),r.get(('ft',L,'u')); z=[x for x in(a,(1-b) if b==b and b is not None else None) if x is not None and x==x]
        if z: o.append((L,np.mean(z)))
    if not o: return np.nan
    return minimize_scalar(lambda la:sum((poisson.sf(L,la)-p)**2 for L,p in o),bounds=(.5,7),method='bounded').x
W2=W.to_dict('index'); R=[]
for i,r in W2.items():
    la=lam(r)
    if la!=la: continue
    x=I.loc[i]; l1=la*sh.get(x.liga,m)
    for L in(.5,1.5,2.5):
        po=poisson.sf(L,l1)
        for s in 'ou':
            p=r.get(('ht',L,s))
            if p is None or p!=p: continue
            c=p+.01+.05*p*(1-p); q=po if s=='o' else 1-po; w=(x.h>L)==(s=='o'); R.append((i,x.liga,x.f,L,s,p,c,q,w,w/c-1))
D=pd.DataFrame(R,columns='pid liga f L s p c q w r'.split()); ds=sorted(D.drop_duplicates('pid').f); c1,c2=ds[len(ds)//2],ds[3*len(ds)//4]; D['fa']=np.where(D.f<c1,1,np.where(D.f<c2,2,3)); print(D.pid.nunique(),D.f.min(),D.f.max(),c1,c2)
def z(x):
    if len(x)<5: return 0,0,0,0
    d=(x.r-x.r.mean()).groupby(x.f).sum(); return len(x),100*x.r.mean(),x.r.sum()/np.sqrt((d**2).sum()),100*x.w.mean()
for L in(.5,1.5,2.5):
    for s in 'ou':
        y=D[(D.L==L)&(D.s==s)&D.c.between(.05,.95)]; k=y[y.fa<3]; v=y[y.q-y.c>=.03]; f=lambda a:f'n{a[0]:4d} {a[1]:+6.1f}% z{a[2]:+.2f} ac{a[3]:.0f}'
        print('Más  ' if s=='o' else 'Menos',L,'| todas',f(z(k)),'| ENT',f(z(v[v.fa==1])),'| ELE',f(z(v[v.fa==2])),'| ciego n',len(v[v.fa==3]),'| modelo-real',round((k.q-k.w).mean(),3),'precio-real',round((k.p-k.w).mean(),3))
