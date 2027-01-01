import pandas as pd,numpy as np
D=pd.read_pickle('/home/user/ag_datos/futbol-tiempo/partidos.pkl'); D['dia']=pd.to_datetime(D.Date,format='mixed',dayfirst=True); n=lambda c:pd.to_numeric(D[c],errors='coerce'); R=[]
iA=sum(1/n('PS'+k) for k in 'HDA'); iB=sum(1/n('Avg'+k) for k in 'HDA'); iC=sum(1/n('PSC'+k) for k in 'HDA')
for s in 'HDA':
    w={'H':D.gl>D.gv,'D':D.gl==D.gv,'A':D.gl<D.gv}[s]; R.append(pd.DataFrame(dict(dia=D.dia,div=D['div'],s=s,o=n('B365'+s),c=n('B365C'+s),A=n('B365'+s)/n('PS'+s)/iA,B=n('B365'+s)/n('Avg'+s)/iB,justo=n('B365'+s)/n('PSC'+s)/iC-1,fin=n('B365'+s)*w-1)))
R=pd.concat(R,ignore_index=True); R=R[(R.o>1)&(R.c>1)].sort_values('dia'); R['q']=R.o/R.c; u=np.sort(R.dia.unique()); d=np.sort(R.dia.values); c1,c2=d[len(d)//2],d[3*len(d)//4]; R['f']=np.where(R.dia<c1,'E',np.where(R.dia<c2,'L','C')); print('cortes',str(c1)[:10],str(c2)[:10],'| Pinnacle a la vez',R.groupby('f').A.count().to_dict(),'media',R.groupby('f').B.count().to_dict())
def st(x,k):
    if len(x)<5: return 0,0,len(x)
    m=x.mean(); e=np.sqrt(((x-m).groupby(k).sum()**2).sum())/len(x); return m,m/e,len(x)
for S in 'AB':
    for a,b in((1,3),(3,8),(8,15),(15,999)):
        for t in(0,1.,1.03,1.06,1.10):
            X=R[(R.o>=a)&(R.o<b)&(R[S]>=t)&R[S].notna()]; z={f:st(X.q[X.f==f]*.95-1,X.dia[X.f==f]) for f in 'ELC'}; ok=t>0 and all(z[f][0]>0 and z[f][1]>2 for f in 'EL') and z['E'][2]>=100 and z['L'][2]>=50
            print(f'{S} cuota {a}-{b} señal ≥{t:<4}',' | '.join(f'{f} n {z[f][2]:6d} {100*z[f][0]:+5.1f}% z {z[f][1]:+5.1f}' for f in 'EL'),('| PASA → CIEGO n %d %+.1f%% z %.1f ; con 0,90 %+.1f%% ; valor justo %+.1f%% ; al final %+.1f%%'%(z['C'][2],100*z['C'][0],z['C'][1],100*(X.q[X.f=='C'].mean()*.9-1),100*X.justo[X.f=='C'].mean(),100*X.fin[X.f=='C'].mean())) if ok else '','| todo: justo %+.1f%% final %+.1f%%'%(100*X.justo.mean(),100*X.fin.mean()))
