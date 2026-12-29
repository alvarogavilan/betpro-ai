"""Cuenta sin resultados: cuántos partidos tienen sede y tiempo fiables, y si el ganador viene cambiado (hándicap contra cuota). Uso: cobertura.py <dir>"""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from base import *
D=tabla(sys.argv[1],True); print(D.groupby('y').agg(n=('id','size'),sede=('lat','count'),tiempo_fiable=('T','count'),ml=('phome','count')).to_string())
for y in(2025,2026): x=D[(D.y==y)&(D.phome-.5).abs().gt(.1)&D.sp.notna()&D.sp.ne(0)]; print(y,'hándicap de acuerdo con el ganador ya corregido',round(((x.sp<0)==(x.phome>.5)).mean(),3),len(x))
print('op',D.groupby('y').op.count().to_dict(),'cl',D.groupby('y').cl.count().to_dict(),'doble',D.groupby('y').doble.sum().to_dict(),'serie',D.groupby('y').serie.value_counts().to_dict())
print('frío ≤ 10 con sede fiable',D[D['T']<=10].groupby('y').size().to_dict())
