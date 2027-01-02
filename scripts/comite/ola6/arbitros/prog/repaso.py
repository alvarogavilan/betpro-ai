# Comprobaciones escritas DESPUÉS de abrir el ciego (informativas; no cambian el veredicto)
import sys,pickle; sys.path.insert(0,'/home/user/ag_datos/ola6/arbitros/prog'); from modelo import *
Z=pickle.load(open(S+'fase1.pkl','rb')); D,P,V=Z['D'],Z['P'],Z['V']; L=(D.s<18).values; A=(D.fecha<c2).values; B=((D.fecha>=c2)&(D.fecha<c3)).values; C=(D.fecha>=c3).values
m0,m1=V['A M0 10%'][0],V['A M1 10%'][0]; x=D[~A&L]; d=P['M1'][~A&L]-P['M0'][~A&L]
k0=-1.1217897; k1=np.quantile(P['M1'][A&L],.1); print('cortes',k0,k1,'corr M0-M1',np.corrcoef(P['M0'][~A&L],P['M1'][~A&L])[0,1].round(5),'M1−M0: min/med/max',d.min().round(3),np.median(d).round(3),d.max().round(3))
q=m0&~A; print('en las de M0: M1 más alta',P['M1'][q].max().round(3),'margen al corte nuevo'); print('duplicados id',D.id.duplicated().sum())
X=D[A][BASE].astype(float); 
def co(a): 
    Y=a[BASE].values.astype(float); mu,sd=Y.mean(0),Y.std(0); Y=(Y-mu)/sd; y=a.z.clip(-45,45).values; return pd.Series(np.linalg.solve(Y.T@Y+200*np.eye(len(BASE)),Y.T@(y-y.mean()))/sd,BASE)
print(pd.DataFrame({'M0 por unidad':co(D[A]),'M1 por unidad':co(D[A&L])}).round(4).T.to_string())
for n,e in(('ELEGIR',B),('CIEGO',C)):
    r=[]
    for m in(m0,m1): u=V['A M0 10%'][1][m&e]; r.append(100*(u>0).sum()/(u!=0).sum())
    print(n,'acierto M0 %.3f M1 %.3f dif %.3f (tope −0,5)'%(r[0],r[1],r[1]-r[0]))
# +0 contra +4 en las mismas apuestas
def g(m,k,c): y=D[m]; return np.where(y.pts<y.to+k,c-1,np.where(y.pts>y.to+k,-1.,0.))
for n,e in(('ENTRENO',A),('ELEGIR',B),('CIEGO',C),('2018-26',~A)):
    for k,c in((2,1.72),(4,1.58)):
        w=g(m0&e,0,1.87)-g(m0&e,k,c); f=D.fecha[m0&e].values; dd=pd.Series(w-w.mean()).groupby(f).sum(); print(f'{n} línea normal menos +{k}: {100*w.mean():+.1f} puntos de ROI, z {w.mean()/(np.sqrt((dd**2).sum())/len(w)):+.2f}',end=' | ')
    print()
for k,c in((0,1.87),(2,1.72),(4,1.58)):
    o=np.argsort(D.fecha[m0&~A].values,kind='stable'); s=g(m0&~A,k,c)[o].cumsum(); print(f'+{k} peor bache {(np.maximum.accumulate(np.r_[0,s])-np.r_[0,s]).max():.1f} importes, gana {s[-1]:.0f}')
# ¿depende de 10 árbitros? (a) elegidos en ELEGIR, mirado en CIEGO; (b) qué pasaría por puro azar al quitar los 10 mejores
R=D.refs.str.split('|'); tr=lambda m,top:~D.refs[m].apply(lambda z:any(i in top for i in z.split('|'))).values
for nom,m in(('M0',m0),('M1',m1)):
    u=pd.Series(V['A M0 10%'][1],index=D.index); t=pd.DataFrame(dict(r=R[m&B],u=u[m&B])).explode('r').groupby('r').u.sum().nlargest(10).index; v=u[m&C][tr(m&C,t)]; print(nom,'CIEGO sin los 10 mejores árbitros de ELEGIR: n',len(v),f'ROI {100*v.mean():+.1f}%')
    u0=u[m&C].values; rr=R[m&C]; rng=np.random.default_rng(1); o=[]
    for _ in range(300):
        w=rng.permutation(u0); E=pd.DataFrame(dict(r=rr.values,u=w)).explode('r').groupby('r').u.sum().nlargest(10).index; o.append(w[tr(m&C,E)].mean())
    print('   quitar los 10 mejores con resultados repartidos al azar entre las mismas apuestas: media',(100*np.mean(o)).round(1),'5-95 %',(100*np.percentile(o,[5,95])).round(1))
# concentración: los 10 árbitros MÁS FRECUENTES y los 10 MÁS RENTABLES de ELEGIR, mirados después
u=pd.Series(V['A M0 10%'][1],index=D.index)
def z(m): v=u[m]; d=(v-v.mean()).groupby(D.fecha[m].values).sum(); return f'n {len(v)} acierta {100*(v>0).sum()/(v!=0).sum():.1f}% ROI {100*v.mean():+.1f}% z{v.mean()/(np.sqrt((d**2).sum())/len(v)):+.2f}'
q=pd.DataFrame(dict(r=R[m0&B],u=u[m0&B])).explode('r').groupby('r').u.agg(['sum','size'])
for nom,top in(('más rentables',q['sum'].nlargest(10).index),('más frecuentes',q['size'].nlargest(10).index)):
    c=D.refs.apply(lambda s:any(i in top for i in s.split('|'))).values; print(f'10 {nom} de ELEGIR, CIEGO: con alguno',z(m0&C&c),'| sin ninguno',z(m0&C&~c),'| apuestas con ellos en 2026-27:',(m0&c&(D.temp==2026).values).sum(),'de',(m0&(D.temp==2026).values).sum())
w=D[m0&C]; f=w.refs.str.split('|').explode().value_counts(); print('árbitros distintos en CIEGO',len(f),'los 10 más frecuentes salen en',round(100*w.refs.apply(lambda s:any(i in f.index[:10] for i in s.split('|'))).mean()),'% de las apuestas')
