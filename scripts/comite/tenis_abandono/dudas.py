"""Dudas de la regla elegida (EV ≥ 2 %, cuota ≤ 3) y versión cubierta en Betfair. La cubierta usa la justa de Pinnacle como sustituto del precio de Betfair
(no hay histórico): en contra a la justa + h (0,5 %, 1 % o 2 %), comisión 2 %. Betfair anula si no acaba el 1.er set. Uso: python3 -W ignore dudas.py V.pkl"""
import sys,numpy as np,pandas as pd
V=pd.read_pickle(sys.argv[1]); z=lambda x:x.mean()/x.std()*len(x)**.5 if len(x)>5 else 0
def zd(d,c='pn'): g=d.groupby('f')[c].sum(); return g.sum()/(g**2).sum()**.5
def ln(t,d,c='pn',e='ev'): print(f"  {t:44} n {len(d):5} EV {100*d[e].mean():+5.2f}% real {100*d[c].mean():+6.2f}% z {z(d[c]):+.2f} (por día {zd(d,c):+.2f})")
R=V[(V.ev>=.02)&(V.O<=3)]; print('SIN CUBRIR, regla elegida'); [ln(p,R[R.per==p]) for p in('ENTRENO','ELEGIR','CIEGO')]; ln('todo',R); [ln(f'{"WTA" if w else "ATP"} {p}',R[(R.per==p)&(R.wta==w)]) for w in(False,True) for p in('ENTRENO','ELEGIR','CIEGO')]
print(' por año:',' · '.join(f"{y}: {100*d.pn.mean():+.0f}% (n {len(d)})" for y,d in R.groupby(R.f.dt.year)))
q=1/V.Av; J=q.groupby(V.id).transform('sum'); V['am']=q/J; V['evm']=V.O*(V.am*(1-.18*(V.rX+V.rY))-.82*V.rY)+(1+(V.O-1)*.8)*V.rY+V.rX-1; R=V[(V.ev>=.02)&(V.O<=3)]
print('Mismas apuestas, EV con la media de todas las casas sin margen (otra vara): ',{p:f'{100*d.evm.mean():+.1f}%' for p,d in R.groupby('per')}); [ln('exigiendo las dos varas ≥ 2 %: '+p,d) for p,d in R[R.evm>=.02].groupby('per')]
x=R.O/R.Mx; [ln(f'Bet365 {t}',d) for t,d in(('es la que más paga',R[x>=.999]),('no es la que más paga',R[x<.999]))]
print(' sin la oferta, mismas apuestas:',{p:f'{100*d.pnn.mean():+.1f}%' for p,d in R.groupby('per')},'· sin la oferta y exigiendo sinp ≥ 2 %:',{p:(len(d),f'{100*d.pnn.mean():+.1f}%') for p,d in V[(V.sinp>=.02)&(V.O<=3)].groupby('per')})
print('\nCUBIERTA (a favor en Bet365, en contra en Betfair)'); c=.02; CR=.8
for h in(.005,.01,.02):
    L=1/V.a*(1+h); k=V.O/(L-c); cr=(V.O-1)*CR; rs,r1=.82,.18
    m_=V.a-rs*V.rY; pw=V.a*(1-r1*(V.rX+V.rY))-rs*V.rY; pl=(1-V.a)*(1-r1*(V.rX+V.rY))-rs*V.rX
    gw=V.O-1-k*(L-1); gyr=cr-k*(L-1); gl=-1+k*(1-c); gxr=k*(1-c); V['evh']=pw*gw+pl*gl+rs*V.rY*gyr+r1*V.rY*cr+rs*V.rX*gxr
    V['pnh']=np.where(V.rt,np.where(V.s1,np.where(V.g==1,gyr,gxr),np.where(V.g==1,cr,0)),np.where(V.g==1,gw,gl)); V['cap']=1+k*(L-1); V['ql']=np.minimum(gw,gl)
    for u in(.01,.02):
        d=V[(V.evh>=u)&(V.O<=6)&(V.ql<=.01)]; 
        for p,e in d.groupby('per'): nm=(e.f.max()-e.f.min()).days/30.4; ln(f'en contra +{100*h:.1f}%, EV≥{u:.0%}, {p} ({len(e)/nm:.0f}/mes, pérdida normal {100*e.ql.mean():.1f}%)',e,'pnh','evh')
