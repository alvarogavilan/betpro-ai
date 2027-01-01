"""Examen único. Uso: examen.py <dir datos> [semilla]"""
import sys,json,random,numpy as np,pandas as pd
O=sys.argv[1]; P=pd.read_pickle(O+'/m.pkl'); N=pd.read_pickle(O+'/lluvia.pkl'); P=P.join(N); C=P[(P.lg=='cfb')&(P['mod']!='')&P.V.notna()].copy(); rng=np.random.default_rng(7)
S=sorted(C.sede_id.unique()|set() if False else set(C.sede_id)); RES=set(random.Random(20261231).sample(S,len(S)//3)); C['res']=C.sede_id.isin(RES)
def gana(d,L,q): return np.where(d.pts<L,q-1,np.where(d.pts>L,-1.,0.))
C['um']=gana(C,C.L,C.q); C['u5']=gana(C,C.L-.5,C.q); C['uap']=np.where(C.ap.notna(),gana(C,C.ap,1.909),np.nan); C['uM']=np.where(C.pts>C.L,.909,np.where(C.pts<C.L,-1.,0.))
m=C.ph+C.hl-C.pa; loc=C.hl>0; qd=np.where(loc,C.dqh,C.dqa).astype(float); qd=np.where((qd>1.7)&(qd<2.2),qd,1.909); C['ud']=np.where(C.hl.isna()|(C.hl==0),np.nan,np.where(m==0,0,np.where((m>0)==loc,qd-1,-1.)))
E=(~C.res)&(C.temp<=2015); L=(~C.res)&C.temp.between(2016,2023); C1=(~C.res)&(C.temp>=2024); C2=C.res
tp,tk=C.pase[E].quantile(2/3),C.pat[E].quantile(1/3)
def reglas(C): return {'1 cruzado ≥10':C.C>=10,'2 cruzado raro ≥+6':C.rC>=6,'3 a lo largo ≥10':C.A>=10,'4 a lo largo raro ≥+6':C.rA>=6,'5 viento raro ≥+6':C.rV>=6,'6 raro + equipos de pase':(C.rV>=6)&(C.pase>=tp),'7 raro + patadores flojos':(C.rV>=6)&(C.pat<=tk),'8 raro + lluvia ≥2':(C.rV>=6)&(C.ll>=2),'9 raro + frío raro':(C.rV>=6)&(C.rT<=-5),'10 raro → no favorito':C.rV>=6}
def zd(d,u):
    d=d[d[u].notna()]; n=len(d)
    if n<8: return n,np.nan,np.nan,np.nan
    x=d[u]; g=(x).groupby(d.dia).sum(); return n,100*x.mean(),g.sum()/np.sqrt((g**2).sum()),100*(x>0).sum()/max(1,(x!=0).sum())
def tx(d,u='um'): n,r,z,a=zd(d,u); return f'n {n:4d} ac {a:4.1f} {r:+6.1f}% z {z:+.2f}' if r==r else f'n {n:4d}'
if __name__=='__main__':
    print(f'campos {len(S)}, reservados {len(RES)}; partidos {len(C)} (ENTRENO {E.sum()}, ELEGIR {L.sum()}, CIEGO-1 {C1.sum()}, CIEGO-2 {C2.sum()}); con eje {C.C.notna().sum()}; tercio de pase ≥ {tp:.3f}, patada ≤ {tk:.3f}')
    print('Menos a todo:',tx(C[E]),'|',tx(C[L])); pasan=[]
    for k,s in reglas(C).items():
        u='ud' if k[:2]=='10' else 'um'; a,b=zd(C[s&E],u),zd(C[s&L],u); ok=a[1]>0 and b[1]>0 and a[2]>1 and b[2]>1; pasan+=[k] if ok else []
        print(f'{k:28s} ENTRENO {tx(C[s&E],u)} | ELEGIR {tx(C[s&L],u)}'+(f' | apertura {tx(C[s&E],"uap")} / {tx(C[s&L],"uap")}' if u=='um' else '')+(' ← PASA' if ok else ''))
    print('\nFísica (puntos − línea, ENTRENO+ELEGIR)'); X=C[E|L]; res=X.pts-X.L
    for n,c in(('cruzado','C'),('a lo largo','A'),('total','V')): print(' ',n,' '.join(f'[{a},{b}) {res[(X[c]>=a)&(X[c]<b)].mean():+.2f} (n {((X[c]>=a)&(X[c]<b)).sum()})' for a,b in((0,3),(3,6),(6,9),(9,12),(12,15),(15,40))))
    k=X.C.notna(); M=np.c_[np.ones(k.sum()),X.C[k],X.A[k]]; y=res[k].values; b_=np.linalg.lstsq(M,y,rcond=None)[0]; e=y-M@b_; se=np.sqrt(np.diag(np.linalg.inv(M.T@M))*e.var()); print('  puntos por mph: cruzado %+.3f (z %+.1f) · a lo largo %+.3f (z %+.1f)'%(b_[1],b_[1]/se[1],b_[2],b_[2]/se[2]))
    y=X.pts[k].values; Q=pd.DataFrame(dict(y=y,s=X.sede_id[k],L=X.L[k],C=X.C[k],A=X.A[k])); 
    print('\nPasan a ciego:',pasan or 'NINGUNA')
    for k in pasan:
        s=reglas(C)[k]; u='ud' if k[:2]=='10' else 'um'; print(f'\n### {k}\n  CIEGO-1 {tx(C[s&C1],u)} | CIEGO-2 {tx(C[s&C2],u)} | JUNTO {tx(C[s&(C1|C2)],u)}')
