"""Examen único (PROTOCOLO.md). Uso: examen.py <osm.json> <dir normales> <uni_x.pkl> <gfs.json>"""
import sys,json,os,glob,numpy as np,pandas as pd
from shapely.geometry import Polygon
from shapely import affinity as af
A=os.path.dirname(os.path.abspath(__file__)); O=json.load(open(sys.argv[1])); E=json.load(open(A+'/estadios.json')); C=json.load(open(sys.argv[4])); dif=lambda a,b:abs((a-b+180)%360-180)
def pl(R,m): t=np.radians(np.linspace(-45,45,19)); return Polygon([(0,0)]+[(R*np.sin(x),R*np.cos(x)) for x in t]).buffer(m,quad_segs=3).simplify(.8)
PL=[(lambda T:af.translate(T,-T.centroid.x,-T.centroid.y))(pl(R,m)) for R in(98,108,118) for m in(3,9,16)]
def eje(g):
    la,lo=g[0]; P=Polygon([((q[1]-lo)*111320*np.cos(np.radians(la)),(q[0]-la)*110540) for q in g]).buffer(0)
    if P.is_empty or not 8000<P.area<22000: return None
    P=P.simplify(1.); c=P.centroid; P=af.translate(P,-c.x,-c.y); s=np.zeros(72)
    for T in PL:
        for i in range(72): Q=af.rotate(T,-i*5,origin=(0,0)); a=Q.intersection(P).area; s[i]=max(s[i],a/(Q.area+P.area-a))
    b=int(s.argmax()); return b*5,round(s[b],2),round(s[b]-max(s[i] for i in range(72) if dif(i*5,b*5)>60),2),round(P.area),la+c.y/110540,lo+c.x/(111320*np.cos(np.radians(la)))
km=lambda a,b,c,d:(((a-c)*110.5)**2+((b-d)*88)**2)**.5; F=[e for e in(eje(w['g']) for w in O['campos'] if w['g'] and 'softball' not in (w['t'] or {}).get('sport','')) if e]; AZ={}
for x in E:
    m=O['m'].get(x[0]) or []
    if not m or m[0][0]<.5: continue
    c=sorted((km(m[0][2],m[0][3],e[4],e[5]),e) for e in F); c=[z for z in c if z[0]<.2]
    if c and c[0][1][1]>=.75 and c[0][1][2]>=.05: AZ[x[0]]=c[0][1][0]
print('campos con nombre',sum(1 for v in O['m'].values() if v and v[0][0]>=.5),'· con orientación fiable',len(AZ),'de',len(E)); print('reparto de orientaciones',np.histogram(list(AZ.values()),bins=range(0,361,45))[0])
U=pd.read_pickle(sys.argv[3]); ciu={x[0]:(x[5],x[6]) for x in E}; U['az']=[AZ.get(str(h),np.nan) if not n and str(h) in ciu and km(la,lo,*ciu[str(h)])<25 else np.nan for h,n,la,lo in zip(U.hid,U.neu.astype(bool),U.lat,U.lon)]
Z=[np.load(f) for f in sorted(glob.glob(sys.argv[2]+'/n_*.npz'))]; R=np.concatenate([z['R'] for z in Z]); y,d,h=(np.concatenate([z[k] for z in Z]) for k in('y','dia','h')); ix={(round(float(a),2),round(float(b),2)):i for i,(a,b) in enumerate(zip(Z[0]['lat'],Z[0]['lon']))}; o=[]
for r in U.itertuples():
    g=C.get(r.id); k=ix.get((round(r.lat,2),round(r.lon,2)))
    if g is None or k is None or r.az!=r.az: o.append((np.nan,)*3); continue
    t=r.t; H=t.hour+24*(t.hour<9.5); dia=(t-pd.Timedelta(hours=8)).dayofyear; m=(abs(d-dia)<=12)&(y!=t.year)&(h==(19 if H<21 else 23)); s,c=np.sin(np.radians(r.az)),np.cos(np.radians(r.az)); f=lambda q:q[1]*s+q[2]*c; n=np.nanmean(R[m][:,:,k],axis=0); o.append((f(g),f(g)-f(n),(g[0]-n[0])*1.8))
U[['fu','dv','dt']]=o; U['I']=3*U.dv+.33*U.dt; X=U[U.I.notna()&U.ap.notna()].copy(); X['dd']=(X.t-pd.Timedelta(hours=8)).dt.date
def liq(D,mas,p=0): z=(D.pts-D.ap+p)*(1 if mas else -1); return pd.Series(np.where(z>0,.87,np.where(z<0,-1.,0)),D.index)
def tx(D,mas,p=0):
    u=liq(D,mas,p); n=len(u)
    if n<10: return f'n {n}'
    g=u.groupby(D.dd).agg(['sum','count']); r=u.mean(); zz=r/(np.sqrt(((g['sum']-r*g['count'])**2).sum())/n); return f'n {n:4d} ac {(u>0).sum()/max((u!=0).sum(),1)*100:4.1f}% ROI {r*100:+5.1f}% z {zz:+.2f}'
print('partidos con todo',len(X),X.y.value_counts().to_dict(),'· desv. viento raro',X.dv.std().round(1),'mph · media',X.dv.mean().round(2)); ok=X.pts.notna(); e=(X.pts-X.ap).clip(-12,12); [print(f'carreras − línea por unidad de {c}: {np.polyfit(X[c],e,1)[0]:+.3f} (corr z {np.corrcoef(X[c],e)[0,1]*len(X)**.5:+.2f})') for c in('dv','dt','I')]
print('todos: Más',tx(X,True),'| Menos',tx(X,False))
for n,k,mas in(('V1 índice ≥ 29,7 → Más',X.I>=29.7,True),('V2 índice ≤ −29,7 → Menos',X.I<=-29.7,False),('V3 viento ≥ +10 → Más',X.dv>=10,True),('V4 viento ≤ −10 → Menos',X.dv<=-10,False)):
    D=X[k]; print(f'\n{n}: {tx(D,mas)}\n   años',{int(a):tx(q,mas) for a,q in D.groupby('y')},'\n   una carrera peor',tx(D,mas,-1 if mas else 1),'| sin temperatura rara',tx(D[D.dt.abs()<14.1],mas),'| solo con ella',tx(D[D.dt.abs()>=14.1],mas))
X.to_pickle(sys.argv[2]+'/x.pkl')
