"""Línea segura y media frente a la normal, mismos partidos (posterior). A precio de referencia y a cuota mínima; en MLB también al precio medio visto en Kalshi."""
from prueba import *
S=pd.read_pickle('esc.pkl'); h=pd.read_pickle('desk.pkl').set_index('id'); AN=dict(viento=40,arbitros=462,pista=51,descanso=131,calor=114,raro=64,contra=107,suma=96,primavera=47,cero=45,vuelo=78); KA=dict(calor=(1.42,1.63,1.91),vuelo=(1.43,1.63,1.91)); tot={}
for m in ORD:
    g=T[(T.m==m)&T.post].reset_index(drop=True); z=((g.pts-g.lin)*g.lado).values
    if m=='descanso': z=np.where(g.real,g.id.map(h.z),z).astype(float)
    e=S[S.m==m].reset_index(drop=True); t=f'{m:10s}'
    for nom,qs in (('ref',list(e.qr)),('mín',list(e.qm)))+((('Kalshi',KA[m]),) if m in KA else ()):
        U=[np.where(z+k>0,q-1,np.where(z+k<0,-1.,0.)) for k,q in zip(e.k,qs)]; a=roi(U[0]-U[2],g.cl); b=roi(U[1]-U[2],g.cl); imp=100 if m=='viento' else 50; eu=AN[m]*imp*a[1]/100; tot[nom]=tot.get(nom,0)+eu
        t+=f' | {nom}: segura {100*U[0].mean():+.1f} media {100*U[1].mean():+.1f} normal {100*U[2].mean():+.1f} %; segura−normal {a[1]:+.1f} z {a[2]:+.2f} ({eu:+.0f} €/año), media−normal {b[1]:+.1f} z {b[2]:+.2f}'
    print(t)
print('suma €/año segura−normal',{k:round(v) for k,v in tot.items()}, '(Kalshi: solo calor y vuelo)')
R=pd.read_pickle('P.pkl'); print({r[0]:(round(AN[r[0]]*r[6]),AN[r[0]]-round(AN[r[0]]*r[6])) for r in R},'apuestas al año fuertes/débiles')
