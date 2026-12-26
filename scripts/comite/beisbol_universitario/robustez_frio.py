"""Pruebas para tumbar «≤ 10 °C → Menos» una vez abierto el ciego. No elige nada. Uso: python3 robustez_frio.py <dir datos>"""
import sys,io,os,contextlib,numpy as np,pandas as pd
d=sys.argv[1]; os.chdir(os.path.dirname(os.path.abspath(__file__))); sys.argv=['x',d,'ciego']; b=io.StringIO()
with contextlib.redirect_stdout(b): exec(open('examen.py').read())
T=D['T']; f=T<=10; r=lambda k,u=None:inf((D.uM if u is None else u)[k]); mes=D.d.str[5:7]
print('todo junto',r(f)); print('por año',{y:r(f&(D.y==y)) for y in (2024,2025,2026)})
print('cortes'); [print(f'  ≤{c} °C',r(T<=c),'| 2026',r((T<=c)&(D.f==3))) for c in (4,6,8,10,12,14,16,18)]
print('tramos',{f'{a}-{a+5}':r((T>a)&(T<=a+5)) for a in range(-5,35,5)})
print('mes: frío | no frío',{m:(r(f&(mes==m)),r(~f&T.notna()&(mes==m))) for m in ('02','03','04','05')})
q=D.uM.where(D.uM<=0,(1+D.uM)/1.03-1); print('cuota 3 % peor',r(f,q)); z=D.z
for p in (.5,1,2,3): 
    for s in (1,-1): x=z-s*p; print(f'  línea {p:g} {"mejor" if s>0 else "peor"}: acierta {100*(x[f]<0).sum()/(x[f]!=0).sum():.1f}% (base sin frío {100*(x[~f]<0).sum()/(x[~f]!=0).sum():.1f}%)',end='')
    print()
g=D[f].groupby('d').uM.agg(['sum','size']); m=D.uM[f].mean(); print('z por días',round(m/(((g['sum']-m*g['size'])**2).sum()**.5/f.sum()),2),'días',len(g),'verdes',round((g['sum']>0).mean(),2),'sin los 5 mejores',r(f&~D.d.isin(g['sum'].nlargest(5).index)))
e=D[f].groupby('sede').uM.agg(['sum','size']); print('sedes',len(e),'sin las 5 mejores',r(f&~D.sede.isin(e['sum'].nlargest(5).index)))
print('viento en contra / a favor con frío',r(f&(D.fuera<0)),r(f&(D.fuera>=0)),'| casas',{c:r(f&(D.casa==c)) for c in D.casa.value_counts().index[:5]})
rg=np.random.default_rng(1); k=D[T.notna()].copy(); k['g']=k.y.astype(str)+k.d.str[5:7]; k['f']=k['T']<=10; o=[]
for _ in range(2000): o.append(k.uM.values[k.groupby('g').f.transform(lambda x:rg.permutation(x.values)).values].mean())
print(f'azar dentro del mismo mes: media {100*np.mean(o):+.1f}%, igualan {100*np.mean(np.array(o)>=D.uM[f].mean()):.2f}%')
if 'era' in D or 'Te' in D: print('con el tiempo medido (ERA5)',r((D.get('Te',D.get('era')))<=10))
print('partidos por mes de temporada',D[f].groupby(D.d.str[:7]).size().to_dict())
