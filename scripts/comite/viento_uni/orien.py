import json,re,sys,numpy as np
from shapely.geometry import Polygon
from shapely import affinity as af, prepared
dif=lambda a,b:abs((a-b+180)%360-180)
def tpl(L,C,mh,ml,me):
    """home en (0,0) mirando al norte: líneas L m, centro C m, mh detrás del home, ml en la línea junto al home, me en el poste"""
    t=np.radians(np.linspace(-45,45,25)); R=L+(C-L)*np.cos(np.linspace(-np.pi/2,np.pi/2,25)); q=[(r*np.sin(x),r*np.cos(x)) for r,x in zip(R,t)]
    s=np.sqrt(.5); izq=(-L*s-me*s,L*s-me*s); der=(-izq[0],izq[1]); m0=(-20*s-ml*s,20*s-ml*s); m1=(-m0[0],m0[1]); b=np.radians(np.linspace(130,230,9)); atr=[(mh*np.sin(x),mh*np.cos(x)) for x in b]
    P=Polygon([izq]+q+[der]+[m1]+atr+[m0]).buffer(0); return P.convex_hull if P.geom_type!='Polygon' else P
PL=[tpl(L,C,mh,ml,me) for L,C in((97,116),(101,122),(104,125)) for mh,ml,me in((3,2,1),(10,8,3),(17,14,5),(18,16,12))]
PL=[af.translate(T,-T.centroid.x,-T.centroid.y).simplify(.5) for T in PL]
def eje(g,paso=5):
    la,lo=np.mean([q[0] for q in g]),np.mean([q[1] for q in g]); P=Polygon([((q[1]-lo)*111320*np.cos(np.radians(la)),(q[0]-la)*110540) for q in g]).buffer(0) if len(g)>3 else None
    if P is None or P.is_empty or not 8000<P.area<18000: return None
    P=P.simplify(1.); c=P.centroid; P=af.translate(P,-c.x,-c.y); n=360//paso; s=np.zeros(n)
    for T in PL:
        k=1.
        for i in range(n): Q=af.rotate(T,-i*paso,origin=(0,0)); a=Q.intersection(P).area; s[i]=max(s[i],a/(Q.area+P.area-a))
    b=int(s.argmax()); o=max((s[i],i*paso) for i in range(n) if dif(i*paso,b*paso)>50); return b*paso,round(float(s[b]),3),round(float(s[b]-o[0]),3),o[1],round(P.area),la+c.y/110540,lo+c.x/(111320*np.cos(np.radians(la)))
