"""Familia F en Kalshi: ¿los derivados (partes, equipos, periodos) son coherentes con el total y el hándicap del partido? Ask real + comisión."""
from com import *; import lightgbm as lgb,sys
d=pd.read_pickle('kal.pkl'); d['y']=d.y.astype(int); d=d[(d.ask-d.bid<=.08)&(d.bid>0)&(d.ask<1)&(d.age<=7200)]; d['mid']=(d.bid+d.ask)/2; d['k']=pd.to_numeric(d.k,errors='coerce')
def med(g):
    g=g.sort_values('k'); 
    if len(g)<2 or g.mid.max()<.5 or g.mid.min()>.5: return np.nan
    return np.interp(-.5,-g.mid.values,g.k.values)
TOT=0;PAS=[]
for dep,pre in(('NFL','KXNFL'),('NCAAF','KXNCAAF'),('NHL','KXNHL')):
    x=d[d.dep==dep]; T=x[x.s==pre+'TOTAL'].groupby('j').apply(med,include_groups=False).to_dict()
    sp=x[(x.s==pre+'SPREAD')].groupby('j').apply(med,include_groups=False).abs().to_dict()
    q=x[x.s.str.contains('TOTAL|SPREAD|1H$|2H$|Q$|P$|OT$|F10G|BTTS|SAVE|FG$|TEAMYDS|TEAMSACK')&x.j.isin(T)].copy()
    q['T']=q.j.map(T); q['S']=q.j.map(sp); q['sc']=q.s.astype('category').cat.codes; q['kr']=q.k/q['T']
    q=q[q['T'].notna()].sort_values('t'); js=q.groupby('j').t.first().sort_values().index; n=len(js); fa=dict(zip(js,['E']*(n//2)+['L']*(n//4)+['C']*(n-n//2-n//4))); q['fase']=q.j.map(fa)
    X=q[['sc','k','T','S','kr','mid']]; b=np.log(q.mid/(1-q.mid)).values; q['pm']=np.nan
    par=dict(objective='binary',learning_rate=.03,num_leaves=8,min_child_samples=200,lambda_l2=30,verbose=-1,num_threads=2,seed=1)
    ej=list(js[:n//2]); c=set(ej[:len(ej)//2])
    def aj(a,te): m=lgb.train(par,lgb.Dataset(X[a],q.y[a],init_score=b[a]),120); return 1/(1+np.exp(-m.predict(X[te],raw_score=True)-b[te]))
    A=q.j.isin(c).values; E2=(q.fase=='E').values&~A; q.loc[E2,'pm']=aj(A,E2); L=(q.fase=='L').values; q.loc[L,'pm']=aj((q.fase=='E').values,L)
    fee=lambda p:.07*p*(1-p)
    for th in(.02,.04,.07):
        out=[]
        for f,m in(('E',E2),('L',L)):
            r=q[m]; ey=r.pm-r.ask-fee(r.ask); en=(1-r.pm)-(1-r.bid)-fee(r.bid)
            a=r[ey>th]; o=r[en>th]; ca=a.ask+fee(a.ask); co=1-o.bid+fee(o.bid)
            out+=z(np.r_[(a.y-ca)/ca,((1-o.y)-co)/co],np.r_[a.j.values,o.j.values])
        TOT+=1; print(dep,n,'partidos th',th,'E n%d %+.1f%% z%.1f | L n%d %+.1f%% z%.1f'%(out[0],out[1]*100,out[2],out[3],out[4]*100,out[5]))
    # periodo a periodo: sesgo por serie con el total alto/bajo
    q['tb']=pd.qcut(q['T'],3,labels=['bajo','medio','alto'],duplicates='drop')
    for s,g in q.groupby('s'):
        for t in('bajo','alto'):
            for l in 'yn':
                h=g[(g.tb==t)]; p=h.ask if l=='y' else 1-h.bid; h=h[(p>.2)&(p<.8)]; p=p[h.index]; c=p+fee(p); w=(h.y if l=='y' else 1-h.y); rr=(w-c)/c
                e=z(rr[h.fase=='E'],h.j[h.fase=='E']); L_=z(rr[h.fase=='L'],h.j[h.fase=='L'])
                if e[0]<60 or L_[0]<30: continue
                TOT+=1
                if e[1]>0 and L_[1]>0 and e[2]>1 and L_[2]>1:
                    C=z(rr[h.fase=='C'],h.j[h.fase=='C']); PAS.append((s,t,l)+e+L_+C)
print('variantes',TOT,'pasan',len(PAS)); [print(p[:3],' '.join('%d %+.3f z%.1f'%p[i:i+3] for i in(3,6,9))) for p in PAS]
