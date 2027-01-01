"""Euros: diferencia en la línea segura, encogida N(0,10 puntos), metida en cinco.py y ascenso.py. Uso: euros.py → salida_euros.json"""
import re,json
from prueba import *
M=eval('{'+re.search(r"M = \{(.*?)\n \'vuelo\'[^\n]*\}",open('cinco.py').read(),re.S).group(0)[5:]); C={r[0]:r[1] for r in pd.read_pickle('P.pkl')}; PAS=dict(viento=5,arbitros=4,pista=4,descanso=4,calor=2,vuelo=2,raro=2,contra=2,suma=2,primavera=2,cero=7); TAU=.10; E={}
h=pd.read_pickle('desk.pkl').set_index('id')
for m in ORD:
    g=T[(T.m==m)&T.post].reset_index(drop=True); qs=M[m][1]; z=(g.pts-g.lin)*g.lado+PAS[m]
    if m=='descanso': r=g.real.values; z=np.where(r,g.id.map(h.z)+PAS[m],z)   # Kalshi: 2.ª parte − línea viva
    g['u']=np.where(z>0,qs-1,np.where(z<0,-1.,0.)); f=(g.s>=C[m]).values; d,se,_=dif(g,f); k=d*TAU**2/(TAU**2+se**2); sh=f.mean(); v=M[m][2]; E[m]=dict(n=sum(M[m][6].values()),parte=sh,dseg=d,se=se,enc=k,vf=v+(1-sh)*k,vd=v-sh*k,acF=(g.u[f]>0).mean(),acD=(g.u[~f]>0).mean())
    print(f"{m:10s} línea segura: fuerte acierta {100*E[m]['acF']:.0f} %, débil {100*E[m]['acD']:.0f} % | dif {100*d:+.1f} ± {100*se:.1f} → encogida {100*k:+.1f} | prudente fuerte {100*E[m]['vf']:+.1f} %, débil {100*E[m]['vd']:+.1f} %")
N=40000
def sim(pl,corte=None):   # pl[m]=(importe fuerte, importe débil)
    r=np.random.default_rng(5); A=np.zeros(N); J=0; met={}
    for m in ORD:
        imp,q,v,sd,_,_,ns=M[m]; e=E[m]; z=r.standard_normal(N); n=e['n']; nf=round(n*e['parte']); x=0
        for k,nn,vv in((0,nf,e['vf']),(1,n-nf,e['vd'])):
            p=np.clip((1+vv+sd*z)/q,0,.98); G=r.binomial(nn,p); x=x+pl[m][k]*(G*q-nn); J+=pl[m][k]*nn
        A+=x; met[m]=round(x.mean())
    return dict(media=round(A.mean()),malo=round(np.quantile(A,.1)),verde=round(100*(A>0).mean(),1),jugado=round(J),metodos=met)
B={m:(M[m][0],)*2 for m in ORD}; S={'hoy (50 €, viento 100 €)':sim(B)}
S['100 € las fuertes de todos']=sim({m:(100,M[m][0]) for m in ORD}); J=S['100 € las fuertes de todos']['jugado']/S['hoy (50 €, viento 100 €)']['jugado']
S['el mismo dinero de más, repartido por igual']=sim({m:(M[m][0]*J,)*2 for m in ORD})
S['100 € las débiles de todos (control)']=sim({m:(M[m][0],100) for m in ORD})
ap=[m for m in('raro','descanso','primavera')]; S['100 € fuertes solo frío raro']=sim({**B,'raro':(100,50)}); S['100 € fuertes solo descanso']=sim({**B,'descanso':(100,50)}); S['viento: 100 € fuertes y 50 € débiles']=sim({**B,'viento':(100,50)}); S['todo a 100 €']=sim({m:(100,100) for m in ORD})
for k,x in S.items(): print(f"{k:46s} jugado {x['jugado']:6d} € media {x['media']:+5d} malo {x['malo']:+5d} verde {x['verde']:.0f} % | por 100 € jugados {100*x['media']/x['jugado']:+.2f}",x['metodos'])
# ascenso.py con las fuertes empezando en 100
RE=dict(viento=0,arbitros=.025,pista=.05,descanso=.03); YA=dict(viento=(12,2.96),arbitros=(22,-1.59),descanso=(3,-.02)); NN=20000
def asc(fu):
    r=np.random.default_rng(7); tot=np.zeros(NN); jug=0
    for k,(imp,q,v,sd,_,_,ns) in M.items():
        z=r.standard_normal(NN); e=E[k]; rE=RE.get(k,.03); pE=(1+rE)/q; vE=q*q*pE*(1-pE); n0,b0=YA.get(k,(0,0.)); n=np.full(NN,n0); s=np.full(NN,b0)
        for m in range(1,13):
            for _ in range(ns.get(m,0)):
                z0=s/np.sqrt(np.maximum(n,1)*(q-1)); zE=(s-n*rE)/np.sqrt(np.maximum(n,1)*vE); pa=(n>=50)&(z0<-2); red=(n>=30)&(zE<-1.5)&~pa; sube=(n>=40)&(z0>=1)&~pa&~red
                f=r.random(NN)<e['parte']; p=np.clip((1+np.where(f,e['vf'],e['vd'])+sd*z)/q,0,.98); alto=sube|(k=='viento')|(f&(k in fu)); dyn=np.where(pa,0,np.where(red,25,np.where(alto,100,50))); x=np.where(r.random(NN)<p,q-1,-1.); tot+=dyn*x; jug+=dyn.mean(); s+=x; n+=1
    return dict(media=round(tot.mean()),malo=round(np.quantile(tot,.1)),verde=round(100*(tot>0).mean(),1),jugado=round(jug))
for n,fu in(('ascenso de hoy',()),('ascenso + todas las fuertes a 100',ORD),('ascenso + fuertes de frío raro',('raro',)),('ascenso + fuertes de descanso',('descanso',))): S[n]=asc(fu); print(f'{n:36s}',S[n])
json.dump(dict(E=E,S=S),open('salida_euros.json','w'),indent=1,default=float)
