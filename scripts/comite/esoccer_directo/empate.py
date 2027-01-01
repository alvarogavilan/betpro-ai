"""Empate final según el marcador al descanso: probabilidad real, estabilidad y cuota mínima. Battle 8 min, 2022-26."""
import numpy as np,pandas as pd
m=pd.read_pickle('/home/user/ag_datos/esoccer/m.pkl').sort_values('date'); m['y']=m.date.str[:4]; h=m.ht_p1-m.ht_p2; f=m.ft_p1-m.ft_p2; m['hd']=h.abs(); m['E']=f==0; m['dia']=m.date.str[:10]; m['tg']=(m.ht_p1+m.ht_p2)
s2=(m.ft_p1+m.ft_p2-m.tg); print('goles 2.ª parte por año',s2.groupby(m.y).mean().round(2).to_dict())
print('\nEmpate final por diferencia al descanso y año'); print(m.pivot_table(index='hd',columns='y',values='E',aggfunc=['mean','size']).round(3).head(4).to_string())
q=m[(m.hd==0)&(m.y>='2025')]; print('\nEmpatados al descanso 2025-26 por marcador'); g=q.groupby('ht_p1').E.agg(['size','mean']); g['min_5%']=1.05/g['mean']; print(g.round(3).to_string())
# parejas igualadas o no: reparto previo de puntos del jugador (todo lo anterior)
w={}; n={}; z=[]
for a,b,x in zip(m.player1_nick,m.player2_nick,f):
    z.append(abs((w.get(a,0)+5)/(n.get(a,0)+10)-(w.get(b,0)+5)/(n.get(b,0)+10))); r=1 if x>0 else .5 if x==0 else 0; w[a]=w.get(a,0)+r; n[a]=n.get(a,0)+1; w[b]=w.get(b,0)+1-r; n[b]=n.get(b,0)+1
m['ig']=z; q=m[(m.hd==0)&(m.y>='2025')]; g=q.groupby(pd.cut(q.ig,[0,.05,.1,.2,1],include_lowest=True),observed=True).E.agg(['size','mean']); g['min_5%']=1.05/g['mean']; print('\nsegún lo igualados que estén los jugadores'); print(g.round(3).to_string())
p=q.groupby(['y',q.date.str[5:7]]).E.mean(); print('\npor mes: mín %.3f máx %.3f'%(p.min(),p.max()))
c=m[m.y>='2025']; print('\nen todos los partidos',c.groupby('y').E.mean().round(3).to_dict()); d=pd.read_pickle('/home/user/ag_datos/esoccer/d2.pkl'); d=d[d.GH.notna()]; print('diciembre 2026, empate final',d.groupby(['src','dur']).apply(lambda g:(round((g.GH==g.GA).mean(),3),len(g))).to_dict())
