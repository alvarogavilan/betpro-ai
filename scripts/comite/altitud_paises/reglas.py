"""B. Reglas con cuota real. Uso: reglas.py <X.pkl> [--ciego]. Sin --ciego no enseña nada desde el 01/07/2025."""
import sys,numpy as np,pandas as pd
X=pd.read_pickle(sys.argv[1]); CIE='--ciego' in sys.argv; X=X[X.ph.notna()&X.otro&~X.neu].copy(); X['f']=np.where(X.t<'2023-07-01',1,np.where(X.t<'2025-07-01',2,3))
def cu(p,q): p=np.asarray(p,float); return np.where(np.isnan(p),np.nan,np.where(p>=.5,q-1,np.where(p==.25,(q-1)/2,np.where(p==0,0,np.where(p==-.25,-.5,-1)))))
g=(X.ph-X.pa).values; T=(X.ph+X.pa-X.to).values; q=lambda c,b=0:np.where(X[c].notna(),1+(X[c]-1)*(1-b),1.87-b*.87)
def apuestas(b=0,dl=0):
    X['ML']=np.where(X.mh.between(1.02,40),np.where(g>0,(X.mh-1)*(1-b),-1.),np.nan); X['HA']=np.where(X.qh.between(1.3,3.2)|(X.qh.isna()&X.sp.notna()),cu(g+X.sp.values-dl,q('qh',b)),np.nan); X['Mas']=cu(T,q('qo',b)); X['Men']=cu(-T,q('qu',b))
apuestas(); im=1/X.mh+1/X.mx+1/X.ma; X['p']=np.where(X.mh.between(1.02,40)&im.between(1,1.3),1/X.mh/im,np.nan)
# R11: logística solo con ENTRENO
E=X[(X.f==1)&X.p.notna()]; lo=lambda p:np.log(p/(1-p)); M=np.c_[np.ones(len(E)),lo(E.p),E.D.clip(-4000,4000)/1000]; y=(E.ph>E.pa).values*1.; w=np.zeros(3)
for _ in range(30): m=1/(1+np.exp(-M@w)); w+=np.linalg.solve(M.T@(M*(m*(1-m))[:,None]),M.T@(y-m))
se=np.sqrt(np.diag(np.linalg.inv(M.T@(M*(m*(1-m))[:,None])))); X['pm']=1/(1+np.exp(-(w[0]+w[1]*lo(X.p)+w[2]*X.D.clip(-4000,4000)/1000)))
L=X.hv<=1000; R1=L&(X.D>=2000)
RE={'R1 llano, D ≥ 2.000':(R1,('ML','HA')),'R2 llano, D ≥ 3.000':(L&(X.D>=3000),('ML','HA')),'R3 primera visita en 2 años':(R1&X.prim,('ML','HA')),'R4 jugó hace ≤ 3 días':(R1&(X.desc<=3),('ML','HA')),'R5 goles':(R1,('Mas','Men')),'R6 vuelta en la altura':(R1&X.vuelta,('ML','HA')),'R7 el de altura baja':((X.hv>=2000)&(X.D<=-2000),('ML','HA')),'R8 selecciones, D ≥ 1.400':(X.sel&L&(X.D>=1400),('ML','HA')),'R9 local no favorito':(R1&(X.mh>=2),('ML','HA')),'R10 local favorito':(R1&(X.mh<2),('ML','HA')),'R11 cuota corregida':((X.D>=1500)&(X.pm*X.mh>1.03),('ML',))}
def tx(u): u=u.dropna(); n=len(u); return f'n {n:3d} ROI {u.mean()*100:+6.1f} % z {u.mean()/(u.std()/n**.5):+.2f}' if n>4 else f'n {n}'
zz=lambda u:u.mean()/(u.std()/len(u)**.5) if len(u)>4 else 0
def pr(d): d=d[d.p.notna()]; return f'gana {(d.ph>d.pa).mean()*100:.1f} % · cuota {d.p.mean()*100:.1f} % (n {len(d)})'
if __name__=='__main__':
    print('partidos entre países con cuota',int(X.p.notna().sum()),'· R11 coeficientes',w.round(3),'error',se.round(3)); V=X if CIE else X[X.f<3]; PASA=[]
    for n,(k,ms) in RE.items():
        print('\n###',n,'·',pr(X[k&(X.f<3)]))
        for m in ms:
            a,b=X[k&(X.f==1)][m].dropna(),X[k&(X.f==2)][m].dropna(); j=pd.concat([a,b]); ok=len(a) and len(b) and a.mean()>0 and b.mean()>0 and zz(j)>=1; PASA+=[(n,m)] if ok else []
            print(f'  {m:3s} ENTRENO {tx(a)} | ELEGIR {tx(b)} | 1+2 {tx(j)}{"   → PASA A CIEGO" if ok else ""}')
            if CIE and (ok or n.startswith('R1 ')):
                c=X[k&(X.f==3)][m].dropna(); u=X[k&(X.t>='2026-01-01')][m].dropna(); s=X[k][m].dropna(); print(f'      CIEGO {tx(c)} | TRES FASES {tx(s)} | 2026: n {len(u)}, aciertos {int((u>0).sum())}, {u.sum()*50:+.0f} € con 50 € · {pr(X[k&(X.f==3)])}')
    print('\nPASAN',PASA)
    k=R1&(X.f<3); print('\nR1 por competición (fases 1+2), hándicap y ganador'); 
    for l,z in X[k].groupby('l'): print(f'  {l:28s} HA {tx(z.HA)} · ML {tx(z.ML)} · {pr(z)}')
    print('  acostumbrado (≥1.500) en sede ≥ 2.200:',tx(X[(X.f<3)&(X.hv>=1500)&(X.als>=2200)].HA),pr(X[(X.f<3)&(X.hv>=1500)&(X.als>=2200)])); print('  control, todos:',{m:tx(X[X.f<3][m]) for m in('ML','HA','Mas','Men')})
