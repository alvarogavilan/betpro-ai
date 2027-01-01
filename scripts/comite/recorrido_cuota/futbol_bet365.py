"""D) Fútbol, Bet365: cuota tomada 1-3 días antes frente a la de cierre. ¿Cuántas cuotas altas bajan y cuánto dejaría cerrar?"""
import pandas as pd,numpy as np
D=pd.read_pickle('/home/user/ag_datos/futbol-tiempo/partidos.pkl'); R=[]
for s,h in(('H','local'),('D','empate'),('A','visitante')):
    x=D[['Date','div','gl','gv','B365H','B365D','B365A','B365CH','B365CD','B365CA','PSCH','PSCD','PSCA']].apply(lambda c:pd.to_numeric(c,errors='coerce') if c.name not in('Date','div') else c); iv=1/x.B365CH+1/x.B365CD+1/x.B365CA; ip=1/x.PSCH+1/x.PSCD+1/x.PSCA
    w={'H':x.gl>x.gv,'D':x.gl==x.gv,'A':x.gl<x.gv}[s]; R.append(pd.DataFrame(dict(dia=pd.to_datetime(x.Date,format='mixed',dayfirst=True),lado=h,o=x['B365'+s],c=x['B365C'+s],pin=(1/x['PSC'+s])/ip,gana=w.astype(float))))
R=pd.concat(R).dropna(subset=['o','c']); R=R[(R.o>1)&(R.c>1)]; R['cash']=R.o/R.c*.95-1; R['final']=R.o*R.gana-1; R['justo']=R.o*R.pin-1; print('apuestas',len(R),R.dia.min().date(),R.dia.max().date())
def f(x):
    m=x.cash; s=(m-m.mean()).groupby(x.dia).sum(); q=x.o/x.c
    return f'n {len(x):6d} | la cuota baja un 20 %+: {100*(q>=1.25).mean():4.1f}%  a la mitad: {100*(q>=2).mean():4.1f}% | sube un 20 %+: {100*(q<=.8).mean():4.1f}% | cerrar antes de empezar: {100*m.mean():+5.1f}% | valor justo al cierre: {100*x.justo.mean():+5.1f}% | esperar al final: {100*x.final.mean():+5.1f}%'
for a,b in((1,2),(2,4),(4,8),(8,15),(15,20),(20,31),(31,200)): print(f'cuota {a}-{b}:',f(R[(R.o>=a)&(R.o<b)]))
G=R[(R.o>=8)]; print('por lado, cuota ≥8:'); [print('  ',k,f(v)) for k,v in G.groupby('lado')]
