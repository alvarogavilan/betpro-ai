"""Orientación (grados del home al centro) por OSM y por la etiqueta oficial. Sin dinero. Uso: orienta.py <osm.json> <tabla.pkl> <orientaciones deducidas> <salida.json>"""
import sys,os,json,numpy as np,pandas as pd
A=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[os.path.join(A,'..','mlb_fisico'),os.path.join(A,'..','hockey_beisbol')]; from base_mlb import parse_viento
O=json.load(open(sys.argv[1])); D=pd.read_pickle(sys.argv[2]); V=json.load(open(sys.argv[3])); S=json.load(open(A+'/sedes.json'))
dif=lambda a,b:abs((a-b+180)%360-180)
from shapely.geometry import Polygon
from shapely import affinity
from functools import lru_cache
@lru_cache(None)
def plantilla(R,m):
    """abanico de 90° con radio R mirando al norte, con m metros de zona de falta por detrás del home"""
    t=np.radians(np.linspace(-45,45,25)); f=[(0,0)]+[(R*np.sin(x),R*np.cos(x)) for x in t]; return Polygon(f).buffer(m,quad_segs=3).simplify(.8)
def eje(g,la,lo):
    """orientación que mejor encaja (IoU) con la plantilla"""
    P=Polygon([((q[1]-lo)*111320*np.cos(np.radians(la)),(q[0]-la)*110540) for q in g]).buffer(0)
    c=P.centroid
    if P.is_empty or P.area<9000 or np.hypot(c.x,c.y)>100: return None
    P=P.simplify(1.); best=(0,None); dd=np.hypot(c.x,c.y); g0=np.degrees(np.arctan2(c.x,c.y))%360   # la coordenada oficial cae en el home (a ~60 m del centro del campo)
    if not 40<=dd<=85: return P.area,float(dd),None,None
    for R in(95,108,120):
        for m in(6,14):
            T=plantilla(R,m); tc=T.centroid; T=affinity.translate(T,-tc.x,-tc.y)
            for az in range(int(g0)-32,int(g0)+33,4):
                Q=affinity.translate(affinity.rotate(T,-az,origin=(0,0)),c.x,c.y); i=Q.intersection(P).area/Q.union(P).area
                if i>best[0]: best=(i,az,T)
    T=best[2]; f=max((affinity.translate(affinity.rotate(T,-z,origin=(0,0)),c.x,c.y).intersection(P).area,z) for z in range(best[1]-4,best[1]+5))
    return P.area,float(np.hypot(c.x,c.y)),float(f[1]%360),round(best[0],2)
R={}
for k,s in S.items():
    C=[]
    for i,w in O.items():
        if (w['t'] or {}).get('leisure')!='pitch' or not w['g'] or 'softball' in (w['t'].get('sport') or '') and 'baseball' not in w['t'].get('sport'): continue
        e=eje(w['g'],s['lat'],s['lon'])
        if e and e[0]>=9000 and e[1]<=100: C.append((e[1],e[0],e[2],e[3],(w['t'].get('name') or '')[:25]))
    if '-v' in sys.argv: print(k,s['nombre'],[(round(x[0]),round(x[1]/1e4,2),None if x[2] is None else round(x[2]),x[4]) for x in sorted(C)])
    C.sort(); c=next((c for c in C if c[2] is not None),None) if C else None
    x=[]
    for r in D[(D.sede==k)&D.u.notna()].itertuples():
        v,a=parse_viento(r.vto) if isinstance(r.vto,str) else (np.nan,np.nan); m=np.hypot(r.u,r.v)
        if v==v and v>=6 and a==a and m>=4: h=np.degrees(np.arctan2(r.u,r.v))-a; x.append((v,np.radians(h)))   # hacia dónde sopla − ángulo oficial
    et=con=np.nan
    if len(x)>=10: c_,s_=sum(v*np.cos(b) for v,b in x),sum(v*np.sin(b) for v,b in x); et=np.degrees(np.arctan2(s_,c_))%360; con=np.hypot(c_,s_)/sum(v for v,_ in x)
    ded=V.get(k,{}).get('grados_hacia_centro',np.nan); osm=c[2] if c else np.nan
    if D.sede.eq(k).sum()>=5: print(f"{s['nombre'][:34]:35s} OSM {osm:6.1f} (a {c[0] if c else -1:4.0f} m, {c[1]/1e4 if c else 0:.2f} ha, {c[3] if c else 0} encaje, candidatos {len(C)}) | etiqueta {et:6.1f} (n {len(x)}, acuerdo {con:.2f}) | deducida {ded:6.1f} | dif OSM-etiqueta {dif(osm,et):5.1f} OSM-deducida {dif(osm,ded):5.1f}  n {D.sede.eq(k).sum()}")
    R[k]=dict(nombre=s['nombre'],osm=None if osm!=osm else round(osm,1),etiqueta=None if et!=et else round(float(et),1),acuerdo=None if con!=con else round(float(con),2),deducida=None if ded!=ded else ded)
json.dump(R,open(sys.argv[4],'w'),ensure_ascii=False,indent=0)
