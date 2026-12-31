"""Partes A y B del protocolo. Uso: casa.py <dir tarj_mercado>"""
import sys,numpy as np,pandas as pd
R=pd.read_pickle(sys.argv[1]+'/R.pkl'); R['u1']=R.y*R.o-1; R['u2']=R.ys*R.o-1; R['imp']=1/R.o; rng=np.random.default_rng(1)
# ---- A
A=R[R.f>='2026-08-01'].copy(); m0=A.y.mean(); A['tasa']=np.log((A.t1+10*m0)/(A.t0+10)); A['lo']=np.log(A.o); A['g']=A.ac.clip(upper=5); A['ei']=A.ev+A.c; A['mes']=pd.to_datetime(A.f).dt.dayofyear/30
CIN=A[A.l.isin(['eng.1','eng.2','esp.1','ita.1','ger.1'])&~((A.l=='eng.1')&(A.jor>19))&~((A.l=='eng.2')&(A.jor>37))]
def hueco(Z,B=300):
    Z=Z.copy(); D=pd.DataFrame({f'g{k}':(Z.g==k).astype(float) for k in range(1,6)}); D['tasa']=Z.tasa; D['nj']=Z.nj/10; M=np.c_[Z.lo,D.values].astype(float); J=pd.factorize(Z.a)[0]; E=pd.factorize(Z.ei)[0]
    def aj(w):
        X=M.copy(); sw=lambda i:np.maximum(np.bincount(i,w),1e-9); a,b=sw(J),sw(E)
        for _ in range(12):
            for i,s in((J,a),(E,b)): X-=np.stack([np.bincount(i,w*X[:,k])/s for k in range(X.shape[1])],1)[i]
        q=np.sqrt(w)[:,None]; return np.linalg.lstsq(X[:,1:]*q,X[:,0]*q[:,0],rcond=None)[0]
    b=aj(np.ones(len(Z))); h=lambda b:b[3]-(b[2]+b[4])/2; n=J.max()+1; s=[]
    for _ in range(B): w=np.bincount(rng.integers(0,n,n),minlength=n)[J].astype(float); s.append(aj(w))
    s=np.array(s); return b,s.std(0),h(b),np.std([h(x) for x in s])
for nom,Z in(('ligas de 5 amarillas',CIN),('control fra.1',A[A.l=='fra.1'])):
    b,e,h,eh=hueco(Z,200); print(f'\n### A · {nom}: n {len(Z)}, jugadores {Z.a.nunique()} · cambio de la cuota (%) frente a llevar 0'); print('  ',' '.join(f'{k}:{(np.exp(b[k-1])-1)*100:+.1f}±{e[k-1]*100:.1f}' for k in range(1,6)),f'· hueco del 4 frente a 3 y 5: {(np.exp(h)-1)*100:+.1f} % (z {h/eh:+.1f})')
    print('   n por amarillas',Z.g.value_counts().sort_index().to_dict())
    for t,k in(('0-3',Z.g<4),('4',Z.g==4),('5+',Z.g==5)): q=Z[k]; print(f'   lleva {t}: sale {q.y.mean()*100:.1f} % implícita {q.imp.mean()*100:.1f} % cociente {q.y.sum()/q.imp.sum():.2f} (±{np.sqrt((q.imp*(1-q.imp)).sum())/q.imp.sum():.2f}) ROI {q.u1.mean()*100:+.1f} % n {len(q)}')
# ---- B
def t(x):
    if len(x)<25: return f'n {len(x):5d}'+' '*36
    g=x.groupby('ev').u1.agg(['sum','size']); r=x.u1.mean(); s=np.sqrt(((g['sum']-r*g['size'])**2).sum())/len(x); return f'n {len(x):5d} sale {x.y.mean()*100:4.1f} (imp {x.imp.mean()*100:4.1f}) ROI {r*100:+6.1f} z {r/s:+5.1f}'
W=R[~R.l.isin(['fifa.friendly'])].copy(); W['top']=W.ec>=W.groupby('te').ec.transform(lambda s:s.quantile(.8)); W['bo']=pd.cut(W.o,[1,2.5,3.5,4.5,6,9,60],right=False).astype(str); W['fav']=np.where(W.mc.isna()|W.mr.isna(),None,np.where(W.mc<.6*W.mr,'favorito claro',np.where(W.mc>W.mr/.6,'no favorito','igualado'))); W['mov']=np.where(np.log(W.o/W.op)<-.07,'baja',np.where(np.log(W.o/W.op)>.07,'sube','quieta')); W['ter']=np.where(W.rn<8,None,pd.cut(W.rt,[0,*W.rt[W.rn>=8].quantile([1/3,2/3]),99],labels=['blando','medio','duro']).astype(object)); W['lig']=np.where(W.groupby('l').ev.transform('size')>=400,W.l,'otras')
# infravalorados: residuo pasado encogido
W=W.sort_values('f'); W['res']=W.y-W.imp*.7; g=W.groupby('a'); W['pas']=(g.res.cumsum()-W.res)/(g.cumcount()+10); W['npa']=g.cumcount(); W['inf']=np.where(W.npa<5,None,pd.qcut(W.pas.where(W.npa>=5),5,labels=['Q1 sobrevalorado','Q2','Q3','Q4','Q5 infravalorado']).astype(object))
W['lle']=np.where(W.l.isin(CIN.l.unique())&(W.f>='2026-08-01'),W.ac.clip(upper=5).astype(str),None); W['ulti']=W.ult.map({0:'no',1:'sí'}); W['cas']=np.where(W.casa,'casa','fuera'); W['gr']=np.where(W.top,'grande','resto'); n=0; pasa=[]
print('\n### B · todo',t(W),'| con Sustituto+ ROI',round(W.u2.mean()*100,1),'· sale',round(W.ys.mean()*100,1))
for d in('bo','pu','lig','gr','cas','fav','lle','ulti','mov','ter','inf'):
    print('\n--',d)
    for v,x in W[W[d].notna()].groupby(d,sort=True):
        n+=1; f=[x[x.fase==q] for q in('ENTRENO','ELEGIR','CIEGO')]; ok=all(len(q)>25 and q.u1.mean()>0 for q in f[:2]); pasa+= [(d,v)] if ok else []
        print(f'{str(v)[:18]:18s} TODO {t(x)} S+ {x.u2.mean()*100:+5.1f} | ENT {t(f[0])[8:]} | ELE {t(f[1])[8:]}'+(f' | CIEGO {t(f[2])}' if ok else ''))
print('\nvariantes',n,'pasan a ciego',pasa)
# margen implícito por cuota para la parte D
z=W[W.o<20]; k=np.polyfit(np.log(z.o),np.log(1),0) if 0 else None
for lo,hi in((2,3),(3,4),(4,5),(5,7),(7,10),(10,20)): x=W[(W.o>=lo)&(W.o<hi)]; print(f'cuota {lo}-{hi}: margen M (impl/real−1) = {x.imp.sum()/x.y.sum()-1:+.0%} · con Sustituto+ {x.imp.sum()/x.ys.sum()-1:+.0%} · n {len(x)}')
