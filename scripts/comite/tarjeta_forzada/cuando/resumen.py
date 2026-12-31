"""Después del ciego: descriptivo con las 14 temporadas (no es prueba) y comparación de modelos más sencillos."""
import sys,json,numpy as np,pandas as pd; sys.path.insert(0,'.')
from comun import *; from conv import *
B=pd.read_pickle(D+'F.pkl'); u=(B.una==1)&B.valida; dm=~B.pos.isin(['EXT','DEL','POR']); jg=u&B.top&B.C2; ct=~(B.una==1)&B.valida&B.top&B.C2; rng=np.random.default_rng(1)
print('Curva 2012-25. normal = lo esperado para esos mismos jugadores; control = mismo calendario con otras cuentas')
for t,k in(('jugada, todos',jg),('jugada, defensas y medios',jg&dm)):
    print(t)
    for m in [0]+MS:
        a=B[k&(B.m==m)]; c=B[ct&(dm if 'def' in t else True)&(B.m==m)]; q=c.ok.sum()/c.pb.sum(); print(f"  m {m}: {tx(a,p='pb')} · control {q:.2f} → neto {a.ok.sum()/a.pb.sum()/q:.2f} · +{(a.ok.mean()-a.pb.mean()*q)*100:.1f} puntos · cuota mín {1.05/a.ok.mean():.1f} · retraso 2 min {a.ok2.mean()*100:.1f} % · por temporada {len(a)/14:.0f}")
a=B[jg]; g=a.game_id.unique(); P={m:a[a.m==m].groupby('game_id')[['ok','pb']].sum().reindex(g,fill_value=0).values for m in MS}; d=[]
for _ in range(4000): i=rng.integers(0,len(g),len(g)); r={m:P[m][i].sum(0) for m in MS}; r={m:v[0]/v[1] for m,v in r.items()}; d.append([r[80]/r[65],r[80]/r[70],r[80]/r[60]])
d=np.array(d); print('¿sube el cociente al esperar al 80? cociente(80)/cociente(m):',{f'm {m}':f'{np.median(d[:,i]):.2f} (90 %: {np.quantile(d[:,i],.05):.2f}-{np.quantile(d[:,i],.95):.2f})' for i,m in enumerate((65,70,60))})
J,_=carga(); J=J.set_index(['game_id','player_id'])[['ymin','C8']]; B['C8']=J.C8.reindex(pd.MultiIndex.from_arrays([B.game_id,B.player_id])).values.astype(bool); print('\nRitmo de amarillas por tramo (en 100 jugadores en el campo y sin tarjeta al empezar el tramo): jugada | normal con otras cuentas')
for m,h in zip([60,65,70,75,80,85],[65,70,75,80,85,999]):
    o=[]
    for k in(jg,ct): x=B[k&(B.m==m)]; y=J.ymin.reindex(pd.MultiIndex.from_arrays([x.game_id,x.player_id])).values; w=(x.ok.values==1)&(y<=h); o.append((w.mean()*100,len(x)))
    print(f'  {m}-{h if h<999 else "final"}: {o[0][0]:.1f} | {o[1][0]:.1f} → ×{o[0][0]/o[1][0]:.2f}')
print('\nMarcador en el 70 (jugada, 2012-25)'); [print(f"  {t}: {tx(B[jg&(B.m==70)&q],p='pb')}") for t,q in(('pierde',B.gd<0),('empate',B.gd==0),('gana de 1',B.gd==1),('gana de 2',B.gd==2),('gana de 3+',B.gd>=3))]
print('Posición en el 70'); [print(f"  {p}: {tx(B[jg&(B.m==70)&(B.pos==p)],p='pb')}") for p in POS]
print('Por temporada (m 70, todos):',{s:f'{x.ok.sum()}/{len(x)}' for s,x in B[jg&(B.m==70)].groupby('season')}); print('Por liga:',{l:tx(x,p='pb') for l,x in B[jg&(B.m==70)].groupby('competition_id')}); x=B[jg&(B.m==70)]; print('ciego sin Portugal:',tx(x[(x.season>=2023)&(x.competition_id!='PO1')],p='pb')); print('cambiados después del 70:',round((x.sal>70).mean()*100),'% de la jugada')
print('\nModelos más sencillos, ajustados en 2012-22 y mirados en ciego (A POSTERIORI)'); V=(B.season>=2023); S={}; N={'M2':'M2 +grande, sig grande, sin sig','M3':'M3 M2+jugada','M4':'M4 M3+defensa o medio','M5':'M5 M4+tasa','M8':'M8 M5+jornada 13-25'}
for m in [0]+MS:
    F=B[u&(B.m==m)]; R=pd.DataFrame(rasgos(F)); e=(F.season<2023).values; o=lg(F.pb.values); y=F.ok.values; j=(R.jug.values==1)&~e; s=f'm {m} real en la jugada {y[j].mean()*100:.1f} % |'
    for n,c in N.items():
        w=newton(R[MOD[c]].values[e],y[e],o[e]); p=sg(o+R[MOD[c]].values@w); L=-2*np.sum(y[~e]*np.log(p[~e])+(1-y[~e])*np.log(1-p[~e])); hi=j&(p>=np.quantile(p[j],.5)); s+=f' {n} {p[j].mean()*100:.1f} (mitad alta {p[hi].mean()*100:.1f}→{y[hi].mean()*100:.1f}; L {L:.1f})'; S.setdefault(n,{})[m]={a:round(float(b),4) for a,b in zip(MOD[c],w)}
    L0=-2*np.sum(y[~e]*np.log(sg(o[~e]))+(1-y[~e])*np.log(1-sg(o[~e]))); print(s,f'· sin conveniencia L {L0:.1f}')
json.dump(S,open(D+'conv_alt.json','w'))
