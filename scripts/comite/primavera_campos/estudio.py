"""Uso: estudio.py <tabla.pkl> <orientaciones.json>"""
import sys,json,numpy as np,pandas as pd
D=pd.read_pickle(sys.argv[1]); O=json.load(open(sys.argv[2])); dif=lambda a,b:abs((a-b+180)%360-180)
az,nue={}, {'2500','2518','2534','2508'}; inf={'4249':O['4249']['osm'],'2526':O['2526']['etiqueta']}
for k,o in O.items():
    if o['osm'] is not None and o['etiqueta'] is not None and dif(o['osm'],o['etiqueta'])<=30: az[k]=o['osm']
    elif o['deducida'] is not None: az[k]=o['deducida']
print('orientación usada',{O[k]['nombre'][:16]:round(v) for k,v in az.items()})
def s(m): a=D.sede.map(m).astype(float); return D.u*np.sin(np.radians(a))+D.v*np.cos(np.radians(a))
D['s']=s(az); D['si']=s(inf); D['peor']=np.where(D.uM.notna(),np.where(D.gl+D.gv<D.to-.5,D.qu-1,np.where(D.gl+D.gv==D.to-.5,0,-1)),np.nan)
def L(n,x,c='uM'):
    r=x[c].dropna(); q=len(r)
    if q<5: print(f'{n:52s} n {q}'); return
    z=r.mean()/(r.std()/q**.5); y=' '.join(f"{a}:{g[c].mean()*100:+.0f}%({g[c].count()})" for a,g in x.groupby('y') if g[c].count()); print(f"{n:52s} n {q:4d}  ROI {r.mean()*100:+6.1f} %  z {z:+.2f}  acierto {(r>0).sum()/max((r!=0).sum(),1)*100:.0f} %  carreras−línea {x.z.mean():+.2f} | {y}")
N=D[D.sede.isin(nue)]; print('partidos con todo:',int((D.s.notna()&D.uM.notna()).sum()),' nuevos',int((N.s.notna()&N.uM.notna()).sum()))
L('PRUEBA 1 · campos nuevos ≤ −6',N[N.s<=-6]); L('  todos los partidos de esos campos',N[N.s.notna()])
for k in nue: L('   '+O[k]['nombre'],N[(N.sede==k)&(N.s<=-6)])
L('  informativo: + Salt River y LECOM',pd.concat([N[N.s<=-6],D[D.si<=-6]])); L('  solo Salt River y LECOM',D[D.si<=-6])
T=D[D.s<=-6]; L('PRUEBA 2 · todos los campos ≤ −6',T); L('  2021-23',T[T.y<=2023]); L('  2024-25',T[T.y>=2024]); L('  media carrera peor',T,'peor'); L('  campos que ya usaba la regla',T[~T.sede.isin(nue)])
for u in(4,5,8,10): L(f'  umbral {u}',D[D.s<=-u])
for e in('FL','AZ'): L('  '+e,T[T.edo==e])
for u in(6,10): L(f'  hacia fuera ≥{u} → Más',D[D.s>=u],'uO')
L('  todos → Menos',D[D.s.notna()]); q=D[D.s.notna()&D.z.notna()]; X=np.c_[np.ones(len(q)),q.s]; b=np.linalg.lstsq(X,q.z,rcond=None)[0]; e=q.z-X@b; se=(e.var()*np.linalg.inv(X.T@X)[1,1])**.5; print(f'carreras−línea por mph hacia fuera: {b[1]:+.3f} ± {se:.3f} (n {len(q)})'); print('casas',T[T.uM.notna()].casa.value_counts().to_dict(),'cuota media',round(T[T.uM.notna()].qu.mean(),3))
