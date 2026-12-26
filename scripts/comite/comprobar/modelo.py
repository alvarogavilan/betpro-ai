"""Modelo de goles para la pestaña «Comprobar» de la app: probabilidad de más goles (1.ª parte, partido) desde un minuto y marcador.
Fuerza de cada equipo actualizada partido a partido (solo con el pasado) + reparto de goles por minuto + corrección por lo ya marcado.
Se ajusta con partidos hasta 30/06/2025 y se comprueba con los posteriores.
Uso: python3 modelo.py fc.json salida.json"""
import json,sys,collections,numpy as np
from math import exp
fc=json.load(open(sys.argv[1])); L=fc['ligas']; E=fc['equipos']; P=sorted((p for p in fc['partidos'] if None not in p[1:8]),key=lambda p:p[1]); CORTE=20250630
K,KL,VIDA=9.,60.,420.                       # partidos de «memoria neutra» por equipo y liga; vida media en días
def ndia(d): import datetime; return datetime.date(d//10000,d//100%100,d%100).toordinal()
g=np.zeros(4); ng=0
Lg=collections.defaultdict(lambda:[0,np.zeros(4)]); T=collections.defaultdict(lambda:[0.,0.,0.,0.,None])   # equipo: marcados, esperados, encajados, esperados
X=np.zeros((len(P),4)); ML=np.zeros((len(P),4)); G=np.array([[p[4],p[5],p[6]-p[4],p[7]-p[5]] for p in P],float); dias=np.array([ndia(p[1]) for p in P])
BASE=np.array([.62,.49,.77,.62])
def fuerza(t,d):
    r=T[t]; f=1. if r[4] is None else .5**((d-r[4])/VIDA); return (r[0]*f+K*1.35)/(r[1]*f+K*1.35),(r[2]*f+K*1.35)/(r[3]*f+K*1.35)
def liga(l): n,s=Lg[l]; return (s+KL*BASE)/(n+KL)
for i,p in enumerate(P):
    m=liga(p[0]); d=dias[i]; ah,dh=fuerza(p[2],d); aa,da=fuerza(p[3],d); ML[i]=m; X[i]=m*[ah*da,aa*dh,ah*da,aa*dh]
    for t,gf,ga,ef,ea in ((p[2],p[6],p[7],(m[0]+m[2])*da,(m[1]+m[3])*aa),(p[3],p[7],p[6],(m[1]+m[3])*dh,(m[0]+m[2])*ah)):
        r=T[t]; f=1. if r[4] is None else .5**((d-r[4])/VIDA); T[t]=[r[0]*f+gf,r[1]*f+ef,r[2]*f+ga,r[3]*f+ea,d]
    n,s=Lg[p[0]]; Lg[p[0]]=[min(n*.9995+1,1500),s*(.9995 if n<1500 else 1499/1500)+G[i]] if n<1500 else [1500,s*(1499/1500)+G[i]]
fec=np.array([p[1] for p in P]); ent=(fec<=CORTE)&(fec>20230701); cie=fec>CORTE
# exponente de encogido: cuánto creer a la fuerza de los equipos (ajustado solo con el tramo de ajuste)
from scipy.optimize import minimize_scalar
def nb(b): l=ML[ent]*(X[ent]/ML[ent])**b; return (l-G[ent]*np.log(l)).sum()
B=float(minimize_scalar(nb,bounds=(.3,1.3),method='bounded').x); X=ML*(X/ML)**B; print('exponente',round(B,3))
print('partidos',len(P),'ajuste',ent.sum(),'comprobación',cie.sum()); print('goles 1T/2T previstos y reales (comprobación)',X[cie].sum(1).mean().round(3),G[cie].sum(1).mean().round(3),'|',X[cie][:,:2].sum(1).mean().round(3),G[cie][:,:2].sum(1).mean().round(3))
# minutos de gol: los primeros (goles al descanso) son de la 1.ª parte
M=[None]*len(P)
for i,p in enumerate(P):
    if p[8] is None: continue
    x=sorted(int(v) for v in p[8].split(',')) if p[8] else []
    if len(x)==p[6]+p[7]: M[i]=x
# la temporada en curso solo trae el minuto del primer gol: fuera esos meses, o quedarían solo los partidos de 0-1 goles
cm=collections.defaultdict(lambda:[0,0])
for i,p in enumerate(P):
    if p[6]+p[7]>=2: c=cm[(p[0],p[1]//100)]; c[0]+=1; c[1]+=M[i] is not None
con=np.array([m is not None and cm[(p[0],p[1]//100)][1]>=.95*cm[(p[0],p[1]//100)][0]>0 for m,p in zip(M,P)]); print('con todos los minutos',con.sum(),'de ellos en comprobación',(con&cie).sum())
H1=np.zeros(46); H2=np.zeros(46)
for i in np.where(con&ent)[0]:
    h=P[i][4]+P[i][5]
    for m in M[i][:h]: H1[min(m,45)]+=1
    for m in M[i][h:]: H2[min(max(m-45,1),45)]+=1
R1=1-np.cumsum(H1)/H1.sum(); R2=1-np.cumsum(H2)/H2.sum(); R1=np.maximum.accumulate(R1[::-1])[::-1]
R1[45]=.0; R2[45]=.0
# en el minuto m (cumplido) queda R[m] de los goles de esa parte; al llegar al 45/90 queda el descuento
D1=(H1[45])/H1.sum(); D2=(H2[45])/H2.sum(); print('goles en 45+ y 90+:',D1.round(3),D2.round(3)); 
def goles(i,m): return sum(1 for v in M[i][:P[i][4]+P[i][5]] if v<=m) if m<=45 else P[i][4]+P[i][5]+sum(1 for v in M[i][P[i][4]+P[i][5]:] if v<=m)
from scipy.stats import poisson
S=X.sum(1); S1=X[:,:2].sum(1); S2=X[:,2:].sum(1)
def jug(i,m): return S1[i]*(1-R1[m]) if m<=45 else S1[i]+S2[i]*(1-R2[m-45])
def que1(i,m): return S1[i]*R1[m]
def quet(i,m): return S1[i]*R1[m]+S2[i] if m<=45 else S2[i]*R2[m-45]
# a: cuánto cambia el ritmo lo ya marcado (gamma): mult=(a+goles)/(a+esperados)
ie=np.where(con&ent)[0]; rng=np.random.default_rng(1); mues=rng.choice(ie,min(9000,len(ie)),replace=False)
def nll(a):
    a=np.exp(a); t=0
    for i,m in zip(mues,rng2.integers(5,85,len(mues))):
        k=goles(i,m); l=quet(i,m)*(a+k)/(a+jug(i,m)); r=P[i][6]+P[i][7]-k; t+=l-r*np.log(max(l,1e-6))
    return t
class R_:                                                  # mismos minutos en cada evaluación
    def integers(s,a,b,n): return np.random.default_rng(7).integers(a,b,n)
rng2=R_(); o=minimize_scalar(nll,bounds=(np.log(.5),np.log(200)),method='bounded'); A=float(np.exp(o.x)); print('a =',round(A,1))
def prob(i,m,k,xs,mitad):
    l=(que1 if mitad else quet)(i,m)*(A+k)/(A+jug(i,m)); return 1-poisson.cdf(xs-1,l)
ic=np.where(con&cie)[0]
if len(ic)<3000: ic=np.where(con&(fec>20250101))[0]; print('(minuto a minuto comprobado desde 01/2025: el ajuste de curva y ritmo comparte algo de ese tramo)')
print('\nminuto a minuto, partidos',len(ic)); sal={}
for nom,mitad,xs in (('gol más en la 1.ª parte',1,1),('2 goles más en la 1.ª parte',1,2),('gol más en el partido',0,1),('2 goles más en el partido',0,2)):
    for m in ((10,15,20,25,30,35) if mitad else (15,30,45,60,70,80)):
        p=[];y=[]
        for i in ic:
            k=goles(i,m); p.append(prob(i,m,k,xs,mitad)); fin=P[i][4]+P[i][5] if mitad else P[i][6]+P[i][7]; y.append(fin-k>=xs)
        p=np.array(p);y=np.array(y,float); q=np.quantile(p,[0,.2,.5,.8,1]); g=np.digitize(p,q[1:-1]); 
        print(f'{nom:28s} min {m:2d}: '+' | '.join(f'{100*p[g==j].mean():.0f}→{100*y[g==j].mean():.0f}' for j in range(4)),f' todo {100*p.mean():.1f}→{100*y.mean():.1f}')
        sal[f'{nom}|{m}']=[round(100*p.mean(),1),round(100*y.mean(),1),len(y)]
# temporada en curso: 0-0 en el minuto m (basta el minuto del primer gol)
ic3=[i for i in np.where(fec>=20260801)[0] if P[i][8] is not None]
for m in (10,15,20,25,30,35):
    j=[i for i in ic3 if not (P[i][4]+P[i][5]>0 and int(P[i][8].split(',')[0])<=m)]; p=np.array([prob(i,m,0,1,1) for i in j]); y=np.array([P[i][4]+P[i][5]>0 for i in j],float); q=np.digitize(p,np.quantile(p,[.25,.5,.75])); print(f'temporada 2026-27, 0-0 en el {m}: '+' | '.join(f'{100*p[q==k].mean():.0f}→{100*y[q==k].mean():.0f}' for k in range(4)),f' todo {100*p.mean():.1f}→{100*y.mean():.1f} n {len(j)}'); sal[f'0-0|{m}']=[round(100*p.mean(),1),round(100*y.mean(),1),len(j)]
# descanso y final (todos los partidos de comprobación)
print('\nsolo con descanso/final, todos los partidos de comprobación')
ic2=np.where(cie)[0]
for nom,l,y in (('gol en la 1.ª parte',S1[ic2],G[ic2,:2].sum(1)),('goles en la 2.ª parte',S2[ic2]*(A+G[ic2,:2].sum(1))/(A+S1[ic2]),G[ic2,2:].sum(1))):
    for xs in (1,2):
        p=1-poisson.cdf(xs-1,l); q=np.quantile(p,[.1,.35,.65,.9]); j=np.digitize(p,q); print(f'{nom:24s} ≥{xs}: '+' | '.join(f'{100*p[j==k].mean():.0f}→{100*(y[j==k]>=xs).mean():.0f}' for k in range(5)))
# resultado y ambos marcan, antes del partido y al descanso (goles que faltan de cada equipo, independientes)
def rejilla(lh,la): 
    k=np.arange(11); return poisson.pmf(k[None,:],lh[:,None])[:,:,None]*poisson.pmf(k[None,:],la[:,None])[:,None,:]
dif=np.arange(11)[:,None]-np.arange(11)[None,:]
for nom,lh,la,h0,a0 in (('antes',X[ic2,0]+X[ic2,2],X[ic2,1]+X[ic2,3],np.zeros(len(ic2)),np.zeros(len(ic2))),('al descanso',X[ic2,2]*(A+G[ic2,:2].sum(1))/(A+S1[ic2]),X[ic2,3]*(A+G[ic2,:2].sum(1))/(A+S1[ic2]),G[ic2,0],G[ic2,1])):
    Z=rejilla(lh,la); d=h0[:,None,None]-a0[:,None,None]+dif[None]; fh=G[ic2,0]+G[ic2,2]; fa=G[ic2,1]+G[ic2,3]
    pa=np.where(h0>0,1,1-np.exp(-lh))*np.where(a0>0,1,1-np.exp(-la))
    for mer,p_,y in (('gana local',(Z*(d>0)).sum((1,2)),fh>fa),('empate',(Z*(d==0)).sum((1,2)),fh==fa),('gana visitante',(Z*(d<0)).sum((1,2)),fh<fa),('ambos marcan',pa,(fh>0)&(fa>0))):
        q=np.quantile(p_,[.1,.35,.65,.9]); j=np.digitize(p_,q); print(f'{nom:12s}{mer:15s}'+' | '.join(f'{100*p_[j==k].mean():.0f}→{100*y[j==k].mean():.0f}' for k in range(5) if (j==k).any())); 
# salida para la app: equipos con partidos desde 2025
hoy=dias.max(); rec=collections.defaultdict(list)
for i,p in enumerate(P):
    if p[1]>20250701: rec[p[2]].append((p[4],p[5],p[6],p[7])); rec[p[3]].append((p[5],p[4],p[7],p[6]))
eq=[]
for t,v in rec.items():
    a,d=fuerza(t,hoy); n=len(v); u=v[-10:]; eq.append([E[t][0],E[t][1],round(a**B,2),round(d**B,2),n,round(100*sum(x[0]+x[1]>0 for x in v)/n),round(100*sum(x[2]+x[3]>2 for x in v)/n),round(sum(x[2] for x in v)/n,2),round(sum(x[3] for x in v)/n,2),round(100*sum(x[0]+x[1]>0 for x in u)/len(u)),round(100*sum(x[2]>0 and x[3]>0 for x in v)/n)])
us={e[1] for e in eq}; lig={i:[L[i]['pais'],L[i]['nombre'],L[i]['partidos'],*[round(float(v),3) for v in liga(i)],L[i].get('pctGol1T')] for i in us}
json.dump(dict(a=round(A,1),r1=[round(float(v),4) for v in R1],r2=[round(float(v),4) for v in R2],d1=round(float(D1),4),d2=round(float(D2),4),base=[round(float(v),3) for v in (X[cie].mean(0))],ligas=lig,equipos=eq,prueba=sal,hasta=int(fec.max()),n=len(P)),open(sys.argv[2],'w'),ensure_ascii=False,separators=(',',':'))
import os; print(len(eq),'equipos',len(lig),'ligas',os.path.getsize(sys.argv[2])//1000,'KB')
