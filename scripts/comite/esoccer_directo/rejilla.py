"""Rejilla de una y dos señales. Uso: rejilla.py [ciego]"""
import sys,numpy as np,pandas as pd
D='/home/user/ag_datos/esoccer/'; d=pd.read_pickle(D+'d2.pkl'); X=pd.read_pickle(D+'X.pkl'); rng=np.random.default_rng(1)
FA=np.where(d.dia<='2026-12-16',0,np.where(d.dia<='2026-12-23',1,2)); print('partidos por fase',np.bincount(FA))
ok=d.mf.notna(); okh=d.mh.notna()
def gan(R,L,o,l): R,L,o=[np.asarray(x,float) for x in (R,L,o)]; g=(R-L)*(1 if l=='mas' else -1); return np.where(g>0,o-1,np.where(g==0,0,-1.))
M={'partido mas':(gan(d.R,d.L,d.o,'mas'),ok),'partido menos':(gan(d.R,d.L,d.u,'menos'),ok),'1a mas':(gan(d.RH,d.LH,d.oh,'mas'),okh),'1a menos':(gan(d.RH,d.LH,d.uh,'menos'),okh)}
for k,(g,v) in M.items(): print(k,[(int((v&(FA==f)).sum()),round(100*g[v&(FA==f)].mean(),1)) for f in range(3)])
S,N=[],[]
for c in X:
    x=X[c].values; q=np.nanquantile(x[FA==0],[.05,.1,.2,.35,.65,.8,.9,.95])
    for p,v in zip((5,10,20,35),q[:4]): S.append(x<=v); N.append(f'{c}<=p{p} ({v:.2f})')
    for p,v in zip((65,80,90,95),q[4:]): S.append(x>=v); N.append(f'{c}>=p{p} ({v:.2f})')
for s in d.src.unique(): S.append((d.src==s).values); N.append('liga '+s)
S.append((d.dur==12).values); N.append('12 min')
for l in (4.5,5.5,6.5,7.5): S.append((d.L==l).values); N.append(f'linea {l}')
S=np.array(S).T.astype(np.float32); k=S.shape[1]; iu=np.triu_indices(k); print('señales',k,'combinaciones',len(iu[0])*4)
dias=d.dia.values; DI=sorted(set(dias)); fd={x:(0 if x<='2026-12-16' else 1 if x<='2026-12-23' else 2) for x in DI}
def tablas(g,v,fases):
    n=np.zeros((3,len(iu[0]))); s=n.copy(); z2=n.copy()
    for x in DI:
        f=fd[x]
        if f not in fases: continue
        w=(dias==x)&v; A=S[w]; nn=(A.T@A)[iu]; ss=(A.T@(A*g[w][:,None].astype(np.float32)))[iu]; n[f]+=nn; s[f]+=ss; yield_=(nn,ss); R_.append((f,nn,ss))
    return n,s
def zdia(f,roi):
    num=np.zeros(len(iu[0])); v=num.copy()
    for ff,nn,ss in R_:
        if ff==f: v+=(ss-roi*nn)**2
    return v
def busca(gs,fases=(0,1)):
    global R_; out=[]
    for m,(g,v) in gs.items():
        R_=[]; n,s=tablas(g,np.asarray(v),fases); r=s/np.maximum(n,1); z=[s[f]/np.sqrt(np.maximum(zdia(f,r[f]),1e-9)) for f in (0,1)]
        p=(n[0]>=100)&(n[1]>=60)&(r[0]>=.03)&(r[1]>=.03)&(z[0]>1.5)&(z[1]>1.5)
        for i in np.where(p)[0]: out.append((min(z[0][i],z[1][i]),m,iu[0][i],iu[1][i],n[:2,i],r[:2,i],z[0][i],z[1][i]))
    return sorted(out,key=lambda x:-x[0])
O=busca(M); print('pasan ENTRENO y ELEGIR:',len(O))
# azar: se barajan los resultados entre partidos del mismo día y la misma línea
B=[]
for b in range(5):
    M2={}
    for m,(g,v) in M.items():
        g2=g.copy(); key=pd.Series(list(zip(FA,d.L if 'part' in m else d.LH,((d.o if 'part' in m else d.oh).fillna(0)*12).round()))); 
        R=(d.R if 'part' in m else d.RH).values.astype(float); R2=R.copy()
        for _,ix in key[np.asarray(v)].groupby(key[np.asarray(v)]).groups.items(): R2[ix]=rng.permutation(R[ix])
        M2[m]=(gan(R2,d.L if 'part' in m else d.LH,{'partido mas':d.o,'partido menos':d.u,'1a mas':d.oh,'1a menos':d.uh}[m],m.split()[-1]),v)
    B.append(len(busca(M2)))
print('pasan con resultados barajados (5 repartos):',B)
sel=[]; 
for o in O:
    w=(S[:,o[2]]*S[:,o[3]]>0)&np.asarray(M[o[1]][1])
    if all((w&x).sum()/min(w.sum(),x.sum())<.7 or m!=o[1] for x,m in sel): sel.append((w,o[1])); print(o[1],'|',N[o[2]],'+',N[o[3]] if o[2]!=o[3] else '','| n',o[4].astype(int),'ROI',(100*o[5]).round(1),'z %.2f %.2f'%(o[6],o[7]), '' if 'ciego' not in sys.argv else (lambda g,dd:'CIEGO n %d ROI %.1f%% z %.2f'%(len(g),100*g.mean(),g.sum()/np.sqrt((pd.Series(g-g.mean()).groupby(dd).sum()**2).sum())))(M[o[1]][0][w&(FA==2)],dias[w&(FA==2)]))
    if len(sel)==10: break
