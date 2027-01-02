"""Estado del partido en los momentos de pausa. Sin precios.
 M1 fin 1.er cuarto · M2 2.º cuarto: primer tiempo muerto entre 7:00 y 6:00 o, si no lo hay, la primera jugada con 6:00 o menos · MH descanso · M3 fin 3.er cuarto · M4 lo mismo en el 4.º.
argv: años. Salida dat/est_<año>.parquet"""
import sys,numpy as np,pandas as pd
D='/home/user/ag_datos/ola6/nba_directo/dat/'
ST=['fga','fgm','tpa','tpm','fta','ftm','ore','tov','pf']
def quintetos(ld,j1,j2,sub,el,per):
    """titulares en pista tras cada jugada (suma de los dos equipos) y segundos de titulares acumulados"""
    n=len(ld); T=[[],[]]; visto=[set(),set()]
    for i in range(n):   # titulares = los 5 primeros que aparecen sin haber entrado desde el banquillo
        l=ld[i]
        if l<0 or j1[i]==0: continue
        if sub[i]:
            a,b=j1[i],j2[i]
            if b and b not in visto[l] and len(T[l])<5: T[l].append(b); visto[l].add(b)
            visto[l].add(a)
        elif j1[i] not in visto[l]:
            visto[l].add(j1[i])
            if len(T[l])<5: T[l].append(j1[i])
        if el[i]>1440 or (len(T[0])==5 and len(T[1])==5): break
    S=[set(T[0]),set(T[1])]; P=[dict.fromkeys(T[0],0),dict.fromkeys(T[1],0)]; out=np.empty(n); c=len(S[0])+len(S[1]); cc=[len(S[0]),len(S[1])]
    for i in range(n):
        l=ld[i]
        if l>=0 and j1[i]:
            p=P[l]
            if sub[i]:
                p.pop(j2[i],None); p[j1[i]]=i; cc[l]=sum(1 for x in p if x in S[l])
            else:
                if j1[i] not in p:
                    if len(p)>=5: del p[min(p,key=p.get)]
                    p[j1[i]]=i; cc[l]=sum(1 for x in p if x in S[l])
                else: p[j1[i]]=i
        out[i]=cc[0]+cc[1]
    return out
def go(y):
    d=pd.read_parquet(D+f'e{y}.parquet'); R=[]; ix=d.groupby('id',sort=False).indices
    A={c:d[c].values for c in d.columns}
    for g,ii in ix.items():
        el,per,ld,w=A['el'][ii],A['per'][ii],A['ld'][ii],A['w'][ii]
        if len(ii)<250 or per.max()<4: continue
        sh=np.maximum.accumulate(A['sh'][ii]); sa=np.maximum.accumulate(A['sa'][ii]); w=np.maximum.accumulate(w); nst=quintetos(ld,A['j1'][ii],A['j2'][ii],A['sub'][ii],el,per)
        dt=np.diff(np.r_[el,el[-1]]).clip(0); ast=np.cumsum(nst*dt)
        to=A['to'][ii]; X={c:A[c][ii].astype(float) for c in ST}; C={(c,l):np.cumsum(X[c]*(ld==l)) for c in ST for l in (0,1)}; fo=A['pf'][ii]&~A['ofo'][ii]
        fin=(int(sh[-1]),int(sa[-1]),int(per.max())); M={}
        for m,p in (('M1',1),('MH',2),('M3',3)): M[m]=np.flatnonzero(per==p)[-1] if (per==p).any() else None
        for m,p in (('M2',2),('M4',4)):
            k=np.flatnonzero((per==p)&((to&(el>=p*720-420))|(el>=p*720-360))); M[m]=k[0] if len(k) else None
        for m,i in M.items():
            if i is None: continue
            r=dict(id=int(g),m=m,el=720.*per[i] if m in('M1','MH','M3') else float(el[i]),w=int(w[i]),sh=int(sh[i]),sa=int(sa[i]),fh=fin[0],fa=fin[1],np=fin[2],nst=nst[i],ast=ast[i]/max(el[i],1),nj=len(ii))
            for c in ST:
                for l in (0,1): r[c+str(l)]=C[(c,l)][i]
            q=(per[:i+1]==per[i]); r['q0']=(fo[:i+1]&q&(ld[:i+1]==0)).sum(); r['q1']=(fo[:i+1]&q&(ld[:i+1]==1)).sum()
            # últimos 6 min de juego antes de la señal: posesiones
            j=np.searchsorted(el[:i+1],r['el']-360); 
            for c in ('fga','ore','tov','fta'): r['u_'+c]=sum(C[(c,l)][i]-(C[(c,l)][j-1] if j>0 else 0) for l in (0,1))
            r['d_reg']=int(sh[per<=4][-1]+sa[per<=4][-1]); R.append(r)
    R=pd.DataFrame(R); R['ses']=y; R=R.merge(pd.read_parquet(D+f'g{y}.parquet'),on='id'); R.to_parquet(D+f'est_{y}.parquet'); print(y,R.id.nunique(),R.m.value_counts().to_dict(),'titulares en pista',R.groupby('m').nst.mean().round(1).to_dict(),'PR',round((R.drop_duplicates('id').np>4).mean(),3),'reloj M2/M4',R[R.m.isin(['M2','M4'])].groupby('m').el.median().to_dict(),flush=True)
for y in sys.argv[1:]: go(int(y))
