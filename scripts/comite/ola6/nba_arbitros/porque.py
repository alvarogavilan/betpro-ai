# Informativo, solo hasta 2020. Uso: porque.py
import sys; sys.argv=['x','nada']; exec(open('estudio.py').read())
h=(ep<=2); rng=np.random.default_rng(1)
def por(val,s):
    d=collections.defaultdict(list)
    for g in np.flatnonzero(s&~np.isnan(val)):
        for x in refs[g]: d[x].append(val[g])
    return d
sg=np.sign(z); hc=dif+sp; f2=np.where(sp==0,np.nan,np.where(sp<0,hc,-hc)); pf=(D.fou_h+D.fou_a).where(lambda x:x>0).values
D['mf']=pf; mfp=D.groupby('temp').mf.transform('mean').values
B={'TL del partido':rs,'faltas del partido':pf-mfp,'puntos − línea':z,'local − hándicap':hc,'favorito − hándicap':f2,'2.ª mitad − línea':(D.pts-p1-D.to2).values}
print('1) ¿Se repite lo de cada árbitro? (correlación; árbitros con ≥150 partidos en pares e impares, ≥100 en cada época) y tamaño real del efecto por árbitro')
par_=np.arange(N)%2==0
for n,v in B.items():
    a,b=por(v,h&par_),por(v,h&~par_); q=[x for x in a if len(a[x])>=150 and len(b.get(x,[]))>=150]; c1=np.corrcoef([np.mean(a[x]) for x in q],[np.mean(b[x]) for x in q])[0,1]
    a2,b2=por(v,ep==1),por(v,ep==2); q2=[x for x in a2 if len(a2[x])>=100 and len(b2.get(x,[]))>=100]; c2=np.corrcoef([np.mean(a2[x]) for x in q2],[np.mean(b2[x]) for x in q2])[0,1]
    w=por(v,h); k=[x for x in w if len(w[x])>=150]; m=np.array([np.mean(w[x]) for x in k]); se2=np.mean([np.var(w[x])/len(w[x]) for x in k]); real=max(0,m.var(ddof=1)-se2)**.5
    print(f'  {n:22s} pares/impares {c1:+.2f} ({len(q)} árb.) · ENTRENO/ELEGIR {c2:+.2f} ({len(q2)}) · dispersión entre árbitros {m.std(ddof=1):.2f}, esperable por puro azar {se2**.5:.2f}, real {real:.2f}')
print('2) ¿La línea ya lo cuenta? trío = suma de tendencias previas en TL')
M={}; tl=np.full(N,np.nan)
for i,j in zip(ini,fin):
    for g in range(i,j):
        if len(refs[g])==3 and min(M.get(x,(0,0))[1] for x in refs[g])>=60: tl[g]=sum(M[x][0]/(M[x][1]+20) for x in refs[g])
    for g in range(i,j):
        if rs[g]==rs[g]:
            for x in refs[g]: u=M.get(x,(0,0)); M[x]=(u[0]+rs[g],u[1]+1)
mov=(D.to-D.too).clip(-8,8).values
for e_ in(1,2):
    s=(ep==e_)&~np.isnan(tl)&~np.isnan(z); q=pd.qcut(tl[s],5,labels=False); o=pd.DataFrame(dict(q=q,tl=rs[s],mov=mov[s],lin=D.to.values[s]-D.groupby('temp').to.transform('mean').values[s],z=z[s])).groupby('q').mean().round(2); print(' época',e_,'corr trío con TL reales',np.corrcoef(tl[s&~np.isnan(rs)],rs[s&~np.isnan(rs)])[0,1].round(3),'con movimiento apertura→cierre',np.corrcoef(tl[s&~np.isnan(mov)],mov[s&~np.isnan(mov)])[0,1].round(3),'con puntos−cierre',np.corrcoef(tl[s],z[s])[0,1].round(3)); print(o.to_string())
print('3) Control: si 10 árbitros (al azar entre los de ≥400 partidos) bajaran de verdad el total X puntos, ¿lo vería la lista? (ENTRENO y ELEGIR)')
can=[x for x,v in por(z,h).items() if len(v)>=400]
for X_ in(0,3,5):
    R=[]
    for s_ in range(6):
        pl=set(rng.permutation(can)[:10]); zz=(D.pts-D.to).values.copy(); perm=np.arange(N)
        for i in np.unique(T): m=np.flatnonzero(T==i); perm[m]=rng.permutation(m)
        zz=zz[perm]-X_*np.array([sum(x in pl for x in q) for q in refs]); _,um=u2(zz,D.qo,D.qu); o=paseo(um)[0][:,0]; R.append([r(um,(o>=1)&(ep==k))[2] for k in(1,2)])
    print('  efecto',X_,'puntos → lista ≥1, ROI medio',np.round(np.mean(R,0),1))
