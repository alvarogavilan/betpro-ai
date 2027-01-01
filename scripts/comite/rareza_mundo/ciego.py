"""Abre el CIEGO SOLO de lo que pasó (F4a) y hace las pruebas de tumbarla. Uso: ciego.py <carpeta> (tras examen.py)"""
import sys,numpy as np,pandas as pd
import cortes as K
D=sys.argv[1]; A=pd.read_pickle(D+'/exam.pkl').drop_duplicates(['src','key']); N='F4a frío → Menos'
def z(r,d):
    k=r.notna(); r,d=r[k],d[k]; n=len(r)
    if n<5: return n,np.nan,np.nan
    m=r.mean(); return n,100*m,m*n/np.sqrt(((r-m).groupby(d).sum()**2).sum())
fm=lambda t:f'{t[0]:4d} {t[1]:+6.1f}% z{t[2]:+.2f}'
m,l=K.reglas(A)[N]; C=A.f.str.startswith('CIEGO'); s=A[m]; c=A[m&C]
for f in ('ENTRENO','ELEGIR','CIEGO-ligas','CIEGO-años'): q=s[s.f==f]; print(f,fm(z(q.menos,q.d)),'acierto',round((q.menos>0).mean(),3),'goles',[round(float(v),2) for v in np.array(z(q.res,q.d)[1:])/[100,1]])
print('CIEGO entero',fm(z(c.menos,c.d)),'acierto',round((c.menos>0).sum()/c.menos.notna().sum(),3),'cuota media',round(c.qu.mean(),3),'goles',[round(float(v),2) for v in np.array(z(c.res,c.d)[1:])/[100,1]])
w=A[C&(A.src!='au')&(A.anual>=20)]; print('referencia: todo sitio cálido, Menos, ciego',fm(z(w.menos,w.d)))
print('cuota 3 % peor',round(100*np.where(c.menos>0,c.menos+1,0)[c.menos.notna()].mean()*.97-100,1) if True else '','· línea un gol entero peor',fm(z(c.menosP,c.d)))
g=c.groupby('d').menos.sum().sort_values(); print('sin 3 mejores días',fm(z(c[~c.d.isin(g.index[-3:])].menos,c[~c.d.isin(g.index[-3:])].d)))
print('por año (todo)',{int(y):fm(z(q.menos,q.d)) for y,q in s.groupby(s.t.dt.year)})
print('ligas ciego',c.groupby('liga').menos.agg(['size','mean']).round(2).sort_values('size',ascending=False).head(14).T.to_dict('list'),list(c.groupby('liga').size().sort_values(ascending=False).head(14).index))
for k in (-4,-5,-7,-8): q=A[C&(A.src!='au')&(A.dT<=k)&(A.anual>=20)]; print('corte',k,fm(z(q.menos,q.d)),end=' | ')
print()
# placebo: previsión y normal de OTRO estadio del mismo país a >200 km, misma hora
Z=np.load(D+'/normal.npz'); NT=Z['N'][:,0].astype('f4'); TT=Z['X'][:,0].astype('f4'); an=A.drop_duplicates('js').set_index('js').anual; S=pd.read_csv(D+'/sitios.csv')
P=A[(A.src!='au')&C&A.menos.notna()].copy(); pf=dict(E='eng',S='eng',D='ger',I='ita',F='fra'); inter=('uefa','fifa','conmebol','concacaf','caf','afc','club')
P['p']=np.where(P.src=='fd','x',P.liga.str.split('.').str[0]); P=P[~P.p.isin(inter)&(P.src=='espn')]; rng=np.random.default_rng(1); r=np.pi/180
op={}
for p,q in P.groupby('p'):
    js=q.js.unique(); la,lo=S.lat.values[js]*r,S.lon.values[js]*r
    for a,i in enumerate(js):
        d=12742*np.arcsin(np.sqrt(np.sin((la-la[a])/2)**2+np.cos(la)*np.cos(la[a])*np.sin((lo-lo[a])/2)**2)); op[i]=js[d>200]
P=P[[len(op[j])>0 for j in P.js]]; AN=np.full(len(S),np.nan); AN[an.index]=an.values; real=P[(P.dT<=-6)&(P.anual>=20)]; print('en las ligas con placebo posible, la verdadera',fm(z(real.menos,real.d)))
O=[]; fila,me=P.fila.values,P.menos.values; L=[op[j] for j in P.js]
for _ in range(500):
    o=np.array([x[int(u*len(x))] for x,u in zip(L,rng.random(len(L)))]); k=(TT[fila,o]-NT[fila,o]<=-6)&(AN[o]>=20)&(P.dT.values>-6); O.append((k.sum(),100*me[k].mean()))
O=np.array(O); print('placebo 500: n',O[:,0].mean().round(),'media',O[:,1].mean().round(1),'% P95',np.quantile(O[:,1],.95).round(1),'superan a la verdadera',(O[:,1]>=100*real.menos.mean()).sum())
q=s[s.t.dt.year==2026]; print('2026: n',q.menos.notna().sum(),'€ con 50',round(50*q.menos.sum()),'aciertos',(q.menos>0).sum())
