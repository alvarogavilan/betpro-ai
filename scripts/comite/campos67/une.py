"""Junta la lectura a ojo con la plantilla automática (orien.py). Entra el campo que se lee claro Y coincide (≤ 20°) con una de las dos mejores orientaciones de la plantilla o con la etiqueta de la MLB. Sin partidos ni dinero. → az_nuevos.json"""
import sys; sys.path.insert(0,'../viento_uni')
from lista import *; from ojo import *; from orien import eje,dif
V={v['nombre']:v['deducida'] for v in json.load(open('../primavera_campos/orientaciones.json')).values()}; R={}
m=dict(json.load(open(D+'ola3_campos67/m.json'))); d=[round(dif(a,m[n])) for n,a in CAL.items()]; print('MLB y primavera: ≤ 20°',sum(q<=20 for q in d),'de',len(d),d); u=json.load(open(D+'ola3_campos67/u.json')); d=[round(dif(a,q[1])) for a,q in zip(CALU,u)]; print('universitarios ya fiables: ≤ 20°',sum(q<=20 for q in d),'de',len(d),'máx',max(d))
for k,(w,g) in F.items():
    e=eje(g); o=OJO[k]; ok=o is not None and ((e and min(dif(o,e[0]),dif(o,e[3]))<=20) or (V.get(E[k][2]) is not None and dif(o,V[E[k][2]])<=20)); print(f'{k:4s} {E[k][2][:30]:31s} part {E[k][7]:3d} ojo {o} plantilla {e and (e[0],e[3],e[1],e[2])}','ENTRA' if ok else 'fuera')
    if ok: R[k]=o
json.dump(R,open('az_nuevos.json','w')); print(len(R),'campos nuevos',sum(E[k][7] for k in R),'partidos')
