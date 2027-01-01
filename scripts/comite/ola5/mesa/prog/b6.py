import pandas as pd,numpy as np
D=pd.read_pickle('/home/user/ag_datos/ola5/mesa/b.pkl'); D['tot']=D.pa+D.pb; m=np.minimum(D.ha,D.hb); D['f']=np.where(D.ha+D.hb<=1,'1 inicio',np.where(m>=4,'3 ambos 4+','2 medio'))
def z(a,b): return (a.mean()-b.mean())/np.sqrt(a.var()/len(a)+b.var()/len(b))
for l in [None]+list(D.lig.unique()):
    q=D[D.lig==l] if l else D; a,b=q[q.f=='3 ambos 4+'],q[q.f=='1 inicio']
    if len(a)<80: continue
    print(f'{str(l):16s} ambos 4+: n {len(a)} >75.5 {(a.tot>75.5).mean():.3f} 5sets {(a.na==5).mean():.3f} 3sets {(a.na==3).mean():.3f} | inicio: n {len(b)} {(b.tot>75.5).mean():.3f} {(b.na==5).mean():.3f} {(b.na==3).mean():.3f} | z total {z((a.tot>75.5)*1.,(b.tot>75.5)*1.):+.1f} z 5sets {z((a.na==5)*1.,(b.na==5)*1.):+.1f} | épocas 5sets',[f'{(a[a.ep==e].na==5).mean():.3f}/{(b[b.ep==e].na==5).mean():.3f}' for e in (0,1,2)])
