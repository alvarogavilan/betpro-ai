"""Cuota mínima por jugador con Sustituto+ para un partido. Sin cuota de casa: solo el modelo, calibrado con todos los titulares hasta el 14/11 y comprobado a ciegas después.
Uso: python3 -W ignore minimas.py <espn_dk.jsonl.gz> <sustituto.jsonl.gz> <id local> <id visitante>"""
import sys,os
src=open(os.path.dirname(os.path.abspath(__file__))+'/modelo.py').read(); src=src[:src.index("MM={ev:")].replace("CS=[0,1,2,3,4,6]","CS=[0,1,2,3,4,5,6]").replace("CS=[0,1,2,3,4,6,9,10]","CS=[0,1,2,3,4,5,6,9,10]"); exec(src)
LO,VI=sys.argv[3:5]; MER=[('Goleador',(4,),1),('Anotar o asistir',(4,5),1),('Remates a puerta',(1,),1),('Remates a puerta',(1,),2),('Remates',(0,),1),('Remates',(0,),2),('Remates',(0,),3),('Faltas hechas',(2,),1),('Faltas hechas',(2,),2),('Faltas recibidas',(3,),1),('Faltas recibidas',(3,),2),('Tarjeta',(6,),1)]
lg=lambda p:np.log(np.clip(p,.003,.997)/(1-np.clip(p,.003,.997)))
def rs(k,cs,t):   # rasgos: prob. del modelo él solo+suplente, ritmo de tiros a puerta y de remates, minutos que deja
    a=sum(k[0][c] for c in cs); b=sum(k[1][c] for c in cs); return [lg(1-poisson.cdf(t-1,a+b)),lg(1-poisson.cdf(t-1,a)),np.log(k[0][1]+k[1][1]+.02),np.log(k[0][0]+k[1][0]+.05),k[2],k[4]]
filas=[]
for f,ev,J,cam in M:
    if not cam or f<'2026-09-10' or not any(x[8] for x in J.values()): continue
    for i,x in J.items():
        k=F.get((ev,i))
        if x[4]==1 and k and k[3]>=4 and not (x[5] or '').startswith('G'):
            s=J.get(cam[i][0]) if i in cam else None; filas.append((f,ev,k,[(g(x,c),g(s,c) if s else 0) for c in range(7)]))
print('titulares con historia',len(filas)); mods={}
for nom,cs,t in MER:
    X=np.array([rs(r[2],cs,t) for r in filas]); y=np.array([sum(r[3][c][0]+r[3][c][1] for c in cs)>=t for r in filas]); y0=np.array([sum(r[3][c][0] for c in cs)>=t for r in filas]); tr=np.array([r[0]<'2026-11-15' for r in filas])
    m=LogisticRegression(C=.5,max_iter=1000).fit(X[tr],y[tr]); p=m.predict_proba(X[~tr])[:,1]; q=pd.qcut(p,5,labels=False,duplicates='drop'); print(f'{nom} {t}+: sin sustituto {y0.mean():.3f} con {y.mean():.3f} · ciego',' '.join(f'{p[q==j].mean():.0%}→{y[~tr][q==j].mean():.0%}' for j in range(5))); mods[nom,t]=LogisticRegression(C=.5,max_iter=1000).fit(X,y)
# jugadores de los dos equipos: último partido y titularidades
U={}; T=defaultdict(int); med=tot[1]/tot[0]
for f,ev,J,cam in M:
    for i,x in J.items():
        if x[3] in(LO,VI): U[i]=(x[1],x[3],x[5] if x[4]==1 else U.get(i,(0,0,None))[2],f[:10]); T[i]+=x[4]
print('último partido en los datos',max(v[3] for v in U.values())); out=[]
for i,(n,te,ps,f) in U.items():
    if T[i]<4 or not ps or ps.startswith('G') or f<'2026-12-01': continue
    p=P9(ps); h=hj[i]; bp=hp[p][1]/hp[p][0]; r=(h[1]+bp*5)/(h[0]+5); L=hr[i][-12:]; re_=(sum(L)+np.mean(pr[p][-3000:])*4)/(len(L)+4); o=riv[VI if te==LO else LO]; ro=(o[1]+med*8)/o[0]/np.maximum(med,1e-6)
    k=(r*(1-re_)*ro,hs[p][1]/hs[p][0]*re_*ro,re_,len(L),te==LO); out.append((te!=LO,n,ps,T[i],f"{95-95*re_:.0f}'")+tuple(round(1.03/mods[a,t].predict_proba([rs(k,cs,t)])[0,1],2) for a,cs,t in MER))
D=pd.DataFrame(out,columns=['v','jugador','pos','tit','sale']+[f'{a[:12]} {t}+' for a,_,t in MER]).sort_values(['v','Goleador 1+']); D['v']=D.v.map({False:'LOC',True:'VIS'}); print(D.to_string(index=False))
