import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from voley import *
print('\n--- V3 y placebo de altura'); f=np.where(K.ph>=K.pa,'h','a'); pf=np.maximum(K.ph,K.pa); c=(pf>=.70)&(pf<=.95); k=K[K.ok].copy(); k['f']=fases(k); k['r']=np.where(f=='h',roi(K.ph,K.yh),roi(K.pa,K.ya))[K.ok.values]; c=c[K.ok.values]; d=k.t.dt.date; w=np.where(k.ph>=k.pa,k.yh,k.ya).astype(float)
for q in('EN','EL','CI'): m=c&(k.f==q); print('V3',q,res(k.r[m].values,d[m]),'acierto',w[m].mean().round(3),'precio',np.maximum(k.ph,k.pa)[m].mean().round(3))
m=c; print('V3 todo',res(k.r[m].values,d[m]),'| un céntimo peor',res(np.where(w[m]==1,1/(pf[K.ok.values][m]+.01+.07*.2)-1,-1),d[m]),'| volumen mediano previo',float(np.median((k.vh+k.va)[m])))
NE=~x.neu.fillna(False).astype(bool); eqs=sorted(set(x.h)); vz=[]
def zalt(h,a):
    X[:,3]=(h&~a&NE).astype(float); b=np.array([1.,.4,0,0])
    for _ in range(6): q=1/(1+np.exp(-X@b)); H=np.linalg.inv((X*(q*(1-q))[:,None]).T@X); b=b+H@(X.T@(y-q))
    return b[3]/H[3,3]**.5
D1=[e for e in eqs if (x.h==e).sum()>=15]; hv,av=x.h.values,x.a.values; real=zalt(es(x.h,ALT).values,(es(x.a,ALT)|es(x.a,MED)).values)
for _ in range(1000): s=set(rng.choice(D1,15,replace=False)); vz.append(zalt(np.array([e in s for e in hv]),np.array([e in s for e in av])))
print('altura z',round(real,2),'grupos al azar que la igualan',(np.array(vz)>=real).mean(),'desv. de z al azar',np.std(vz).round(2)); z=es(x.h,ALT)&~es(x.a,ALT)&~es(x.a,MED)&NE; print('por año',{int(q):(int((z&(x.y==q)).sum()),round(float(x.w[z&(x.y==q)].mean()),3)) for q in(2025,2026)})
