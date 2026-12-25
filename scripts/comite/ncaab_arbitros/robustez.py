# Intentos de tumbar la regla afinada. Mismos argumentos que afinado.py
import os
a=os.path.dirname(os.path.abspath(__file__)); exec(compile(open(a+'/afinado.py').read().replace("aqui=os.path.dirname(os.path.abspath(__file__))","aqui=a"),'af','exec'))
print('\n=== ROBUSTEZ'); n0=len(P)
print('apertura y cierre casi iguales (|dif|<=3)',inf(P[(P.to-P.too).abs()<=3])); print('a la línea de APERTURA (−110)',end=' '); x=P[P.too.between(90,220)]; r=np.where(x.pts<x.too,1/1.1,np.where(x.pts>x.too,-1,0)); print(len(x),f'{100*r.mean():+.1f}%')
print('sin partidos a más de 45 puntos de la línea',inf(P[P.z.abs()<=45])); print('línea 1 / 2 puntos peor:',[f'{100*np.where(P.pts<P.to-k,P.q-1,np.where(P.pts>P.to-k,-1,0)).mean():+.1f}%' for k in(1,2,3)])
print('a cuota fija 1,83 / 1,87:',[f'{100*np.where(P.pts<P.to,c-1,np.where(P.pts>P.to,-1,0)).mean():+.1f}%' for c in(1.83,1.87)])
F0=F
def prueba(nom,cols):
    global F
    F=cols; aa=A.copy(); f,_=fit(aa); bb=B.copy(); bb['p']=f(bb); print(nom,'mismo nº de apuestas:',inf(bb.nsmallest(n0,'p'))); F=F0
prueba('solo árbitros',F0[:4]); prueba('árbitros y equipos, sin línea ni hándicap',F0[:6]+F0[8:]); prueba('SIN árbitros (equipos, línea, hándicap)',['e_r_fta','e_r_fou','to','abs_sp'])
print('exigiendo además trío en la mitad que menos pita',inf(P[(P.p_r_fta<=.5)]),'| trío en la mitad que más pita',inf(P[P.p_r_fta>.5]))
W=B.copy(); W['ym']=W.fecha.dt.to_period('M').astype(str); k=P.fecha.dt.to_period('M').astype(str).value_counts(); Z=np.zeros(3000)
for ym,g in W.groupby('ym'):
    c=k.get(ym,0)
    if c: u_=g.u.values; Z+=u_[np.argsort(rng.random((3000,len(u_))),axis=1)[:,:c]].sum(1)
print('azar',round(100*(Z/n0).mean(),1),'% veces que iguala',(Z/n0>=P.u.mean()).mean())
sem=P.groupby(P.fecha.dt.to_period('W')).u.sum().sort_values(ascending=False).index[:3]; print('sin 3 mejores semanas',inf(P[~P.fecha.dt.to_period('W').isin(sem)]))
P=P.copy(); P['hE']=P.t.dt.tz_convert('Europe/Madrid').dt.hour; P['tr']=np.where(P.hE.between(12,22),'12-23h',np.where(P.hE==23,'23-24h',np.where(P.hE.between(0,1),'0-2h','2-7h')))
for t,g in P.groupby('tr'): print('hora de España',t,inf(g))
u5=P[P.temp>=2024]; print('por mes desde 2024',u5.groupby(u5.fecha.dt.strftime('%Y-%m')).size().to_dict()); print('ídem antes de las 24 h',u5[u5.tr.isin(['12-23h','23-24h'])].groupby(u5.fecha.dt.strftime('%Y-%m')).size().to_dict())
for nom,x in(('todas',P),('hasta las 24 h',P[P.tr.isin(['12-23h','23-24h'])])):
    m=x.groupby(x.fecha.dt.strftime('%Y-%m')).u.agg(['sum','size']); m=m[m['size']>=15]; d=x.groupby('fecha').u.sum(); print(nom,'meses verdes',f"{(m['sum']>0).mean():.0%} de {len(m)}",'días verdes',f'{(d>0).mean():.0%}','peor mes',round(m['sum'].min(),1),'importes; media/mes',round(m['sum'].mean(),2))
print('4 puntos de margen: acierto por tramo',[f"{t} {100*(g.pts<g.to+4).sum()/(g.pts!=g.to+4).sum():.1f}% ({len(g)})" for t,g in P.groupby('tr')])
