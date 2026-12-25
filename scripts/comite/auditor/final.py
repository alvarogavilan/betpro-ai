# Ventaja honesta por línea, ganancia a la cuota mínima de los avisos y días verdes esperados
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from base import *
D=pd.read_pickle(S+'pista.pkl'); us=D.neu.astype(bool)&D.to.between(90,220)&(D.pts>=70); n=D[us&~(D.m<=-3.19)&(D.temp>=2016)]; p=D[D.m<=-3.19]; ac=lambda x,k:(x.pts<x.to+k).sum()/(x.pts!=x.to+k).sum(); c=ac(n,0)
def post(roi,se,m=-.03,s=.04): w=s*s/(s*s+se*se); return m+w*(roi-m),(s*s*se*se/(s*s+se*se))**.5
for nom,roi,se in(('pista, ciego crudo',.120,.054),('pista, regresión del ciego',.041,.034),('pista, regresión de todo',.066,.021),('pista, todo crudo',.125,.031),('árbitros examen',.063,.017),('viento 2021-26 medido',.122,.049),('viento 2006-26 medido',.041,.025),('viento, primer aviso 2024-26 a media línea',.019,.061)):
    a,b=post(roi,se); print(f'{nom:45s} {100*roi:+.1f}% ± {100*se:.1f} → encogida {100*a:+.1f}% ± {100*b:.1f}')
base={k:.5+ac(n,k)-c for k in(0,2,4)}; print('neutral normal centrado',{k:round(v,3) for k,v in base.items()},'| regla cruda',{k:round(ac(p,k),3) for k in base})
print('PISTA con acierto honesto 54,5 % en la línea normal')
for k,mi in((0,1.80),(2,1.68),(4,1.55)): q=base[k]+.045*(1-.02*k); print(f'  +{k} acierto {q:.1%} equilibrio {1/q:.2f} | mínima actual {mi} → {100*(q*mi-1):+.1f}% | para ganar 3 % pedir {1.03/q:.2f}')
V=pd.read_pickle(S+'vivo.pkl'); print('ÁRBITROS en directo, 80 % de la ventaja del examen')
for k,mi,e in((0,1.83,.062),(2,1.68,.064),(4,1.57,.057)): f={0:.5,2:V.m2.mean(),4:V.m4.mean()}[k]; q=f+.8*e; c_=V[f'c{k}'].mean(); print(f'  +{k} acierto {q:.1%} equilibrio {1/q:.2f} | mínima {mi} → {100*(q*mi-1):+.1f}% | precio Kalshi {1/c_:.2f} → {100*(q/c_-1):+.1f}% | para ganar 3 % pedir {1.03/q:.2f} | Kalshi llega a esa cuota en {(1/V[f"c{k}"]>=1.03/q).mean():.0%}')
print('VIENTO')
for k,mi,q in((0,1.87,.552),(3,1.60,.642),(5,1.48,.692)): print(f'  +{k} acierto {q:.1%} equilibrio {1/q:.2f} | mínima {mi} → {100*(q*mi-1):+.1f}% | para ganar 3 % pedir {1.03/q:.2f}')
# un año con ventajas honestas: calendario real de los últimos 5 años, sorteando resultados
A=pd.read_pickle(S+'arb.pkl'); a=A[A.val&(A.p<=-1.1217897481493453)&(A.temp>=2021)&(A.temp<=2025)]; P=p[(p.temp>=2021)&(p.temp<=2025)]; N=pd.read_pickle(S+'nfl.pkl'); N=N[N.aire&(N.season>=2021)&(N.season<=2025)&(N.wind.fillna(N.f0)>=10)]
K=pd.concat([pd.DataFrame(dict(d=x.dia.values,r=r_)) for r_,x in(('a',a),('p',P),('v',N))]); i=pd.factorize(K.d)[0]; rng=np.random.default_rng(5)
for nom,pl in(('ahora: segura, 100/50/50',dict(a=(.652,1.57,50),p=(.642,1.57,50),v=(.692,1.48,100))),('líneas normales, 100/50/50',dict(a=(.55,1.88,50),p=(.545,1.91,50),v=(.552,1.87,100))),('propuesta: +2 árbitros, normal pista, +3 viento; 50 en todo',dict(a=(.606,1.71,50),p=(.545,1.91,50),v=(.642,1.61,50)))):
    pr,q,w=[K.r.map({k:v[j] for k,v in pl.items()}).values for j in range(3)]; G=[];Vd=[];M=[]
    for _ in range(400):
        g=np.where(rng.random(len(K))<pr,q-1,-1)*w; d=np.bincount(i,g); G.append(g.sum()/5); Vd.append((d>0).mean()); cu=d[np.argsort(pd.unique(K.d))].cumsum(); M.append((np.maximum.accumulate(cu)-cu).max())
    G=np.array(G); print(f'{nom:60s} {len(K)/5:.0f}/año · jugado {w.sum()/5:.0f} € · ganancia {G.mean():+.0f} €/año ({100*G.mean()*5/w.sum():+.1f}%) · días verdes {100*np.mean(Vd):.0f}% · bache típico en 5 años {np.median(M):.0f} €, malo (1 de 10) {np.quantile(M,.9):.0f} €')
