"""Campos y viento normal para el aviso en directo. Uso: exporta_vivo.py <x2.pkl> <dir normales> <salida.json>
{equipo ESPN: [campo, lat, lon, orientación, [viento hacia fuera normal mph por día del año desde el 40 (19 UTC)], [ídem 23 UTC]]}. Mismo cálculo que examen.py (±12 días), con todos los años."""
import sys,os,json,glob,numpy as np,pandas as pd
A=os.path.dirname(os.path.abspath(__file__)); X=pd.read_pickle(sys.argv[1]); E={x[0]:x for x in json.load(open(A+'/estadios.json'))}; Z=[np.load(f) for f in sorted(glob.glob(sys.argv[2]+'/n_*.npz'))]; R=np.concatenate([z['R'] for z in Z]); d,h=(np.concatenate([z[k] for z in Z]) for k in('dia','h')); ix={(round(float(a),2),round(float(b),2)):i for i,(a,b) in enumerate(zip(Z[0]['lat'],Z[0]['lon']))}; O={}
for hid,g in X.groupby(X.hid.astype(str)):
    if E[hid][2]=="Smith's Ballpark": continue   # Utah: posible cambio de campo; ESPN ya no da el nombre y no se puede comprobar
    la,lo=g.groupby([g.lat,g.lon]).size().idxmax(); k=ix[(round(la,2),round(lo,2))]; r=np.radians(g.az.iloc[0]); f=R[:,1,k]*np.sin(r)+R[:,2,k]*np.cos(r); O[hid]=[E[hid][2],round(float(la),4),round(float(lo),4),float(g.az.iloc[0]),*[[round(float(np.nanmean(f[(np.abs(d-j)<=12)&(h==H)])),2) for j in range(40,184)] for H in(19,23)]]
json.dump(O,open(sys.argv[3],'w'),ensure_ascii=False,separators=(',',':')); print(len(O),'campos',os.path.getsize(sys.argv[3])//1024,'KB'); print([(v[0],v[3]) for v in O.values()][:12])
