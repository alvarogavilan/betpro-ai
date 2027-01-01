"""¿Son independientes los campos reservados de 2024-25? Comparten día y anticiclón con los del entreno. Y control del anexo 3 con frío y viento en partidos sin cuota. Uso: independencia.py <tabla.pkl> <x3.pkl>"""
import sys,numpy as np,pandas as pd
from examen import U,liq,st,tx
X3=pd.read_pickle(sys.argv[2]).drop_duplicates('id').set_index('id'); dv=U.dv.where(U.dv.notna(),U.id.map(X3.dv)); nt=~((dv<=-10)|(U.x<=-7.8)); r=U.dpr>=8; L=liq(U,'Menos'); f=lambda m:tx(st(L[m],U.dd)); rs=U.resv&(U.y<2026); vis=set(U.dd[r&~rs&(U.y<2026)]); ve=set(d+pd.Timedelta(days=k) for d in vis for k in(-1,0,1))
print('reservados 2024-25:',f(r&rs),'| mismo día que una apuesta del entreno',f(r&rs&U.dd.isin(vis)),'| a 2 días o más de cualquiera',f(r&rs&~U.dd.isin(ve)))
ind=r&((U.y==2026)|(rs&~U.dd.isin(ve))); print('ciego de verdad independiente',f(ind),'| y sin V4 ni frío',f(ind&nt))
for y in(2024,2025,2026): m=r&(U.y==y)&L.notna(); print(y,'todas: n',int(m.sum()),'días',U.dd[m].nunique(),'€',round(50*L[m].sum()),'| solo las nuevas: n',int((m&nt).sum()),'aciertos',int((L[m&nt]>0).sum()),'€',round(50*L[m&nt].sum()))
print('nuevas, media carrera peor 2026',tx(st(liq(U,'Menos',peor=.5)[r&nt&(U.y==2026)],U.dd)))
