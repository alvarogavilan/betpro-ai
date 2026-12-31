"""CIEGO 2023-25, una sola vez, con modelo.json congelado."""
import sys,json,itertools,numpy as np,pandas as pd; sys.path.insert(0,'.')
from comun import *; from conv import rasgos,sg
S=json.load(open('modelo_congelado_M8.json')); J,C=carga(); go,ta,ca=(pd.read_pickle(D+f+'.pkl') for f in('goles','tarjetas','cambios')); O=[]
for m in [0]+MS:
    if m==0: F=J[J.tit==1].copy(); F['ok']=F.y; F['ok2']=F.y; F['gd']=0; F['m']=0
    else: F=foto(J,m,go,ta,ca); F['ok2']=((F.ok==1)&(F.ymin>m+2)).astype(int)
    b=S['base'][str(m)]; c=[k for k in b if k!='cte']; x=b['cte']+F[c].values.astype(float)@np.array([b[k] for k in c]); F['pb']=sg(x); k=(F.valida&(F.una==1)).values; R=rasgos(F[k]); x[k]+=sum(v*R[n].values for n,v in S['conveniencia'][str(m)].items()); F['p']=sg(x)
    F['roja_sola']=((F.ok==0)&(F.rmin>m)&(F.rdir==True)).astype(int); O.append(F[['game_id','player_id','season','competition_id','club','pos','tasa','arb','jor','j1','una','valida','top','C1','C2','C6','C9','m','ok','ok2','p','pb','gd','roja_sola','camb' if m else 'cap','sal']])
B=pd.concat(O,ignore_index=True); B.to_pickle(D+'F.pkl'); v=B.season>=2023; V=B[v]; u=V.una.eq(1)&V.valida; dm=~V.pos.isin(['EXT','DEL','POR']); jg=u&V.top&V.C2
def t1(a,p='pb'): return f"{tx(a,p=p)} · prometía el modelo {a.p.mean()*100:.1f} % · cuota mínima {1.05/max(a.ok.mean(),1e-9):.2f}" if len(a)>9 else f'n {len(a)}'
print('CIEGO 2023-25 · cociente = real / lo normal del mismo jugador y partido sin la conveniencia\n1. PRINCIPAL'); [print(f'  jugada, defensas y medios, m {m}: {t1(V[jg&dm&(V.m==m)])}') for m in(70,80,0)]
print('2. Curva'); 
for t,k in(('jugada, todos',jg),('jugada, defensas y medios',jg&dm)): print(' ',t); [print(f'    m {m}: {t1(V[k&(V.m==m)])} · con 2 min de retraso {V.ok2[k&(V.m==m)].mean()*100:.1f} %') for m in [0]+MS]
print('3. Otras')
for t,k in(('jugada tasa ≥0,25',jg&(np.exp(V.tasa)>=.25)),('jugada jornadas 13-25',jg&V.jor.between(13,25)),('C1 grandes',u&V.top&V.C1),('C9 grandes',u&V.top&V.C9),('siguiente grande, grandes (evitar)',u&V.top&V.C6),('a una, todos',u),('control: jugada con otras cuentas',~u&V.valida&V.top&V.C2),('jugada en equipos NO grandes',u&~V.top&V.C2),('jugada sin aplazados',jg&(V.j1==V.jor+1))): [print(f'  {t:36s} m {m}: {t1(V[k&(V.m==m)])}') for m in(0,70,80)]
print('4. Calibración del modelo final (todos)')
for m in [0]+MS:
    a=V[V.m==m]; q=pd.qcut(a.p,10,duplicates='drop'); print(f"  m {m}: real/prometido {a.ok.sum()/a.p.sum():.3f} n {len(a)} | "+' '.join(f'{x*100:.1f}→{y*100:.1f}' for x,y in zip(a.p.groupby(q).mean(),a.ok.groupby(q).mean()))); w=V[u&(V.m==m)]; print(f'      a una: {w.ok.sum()/w.p.sum():.3f} (n {len(w)})  roja directa sin amarilla suma {a.roja_sola.mean()*100:.2f} puntos')
print('5. Umbrales del modelo en la jugada'); [print(f'  m {m} p ≥ {h}: {t1(V[jg&(V.m==m)&(V.p>=h)])}') for m,h in((70,.12),(70,.18),(80,.12),(0,.25),(0,.33))]
print('7. Por liga y temporada (jugada defensas y medios)'); 
for m in(0,70):
    k=jg&dm&(V.m==m); print(' m',m,{l:tx(V[k&(V.competition_id==l)],p='pb') for l in V.competition_id.unique()}); print('   ',{s:tx(V[k&(V.season==s)],p='pb') for s in(2023,2024,2025)})
# 6. las 20 situaciones
tr=~v; B['con']=np.where((B.una==1)&B.valida&B.top&B.C9,'le conviene, grande',np.where((B.una==1)&B.valida,'a una','resto')); B['ta3']=np.select([np.exp(B.tasa)<.15,np.exp(B.tasa)<.25],['tasa<.15','.15-.25'],'≥.25'); B['ar3']=np.select([B.arb<-.05,B.arb<=.05],['árb flojo','árb medio'],'árb duro'); B['mar']=np.where(B.m==0,'',np.select([B.gd<0,B.gd==0,B.gd==1],['perdiendo','empate','gana de 1'],'gana de 2+'))
def tabla(g,nmin,mm,B=B):
    a=B[B.m.isin(mm)]; e=a[a.season<2023].groupby(g).agg(n=('ok','size'),prom=('p','mean'),real=('ok','mean')); c=a[a.season>=2023].groupby(g).agg(n_c=('ok','size'),real_c=('ok','mean'),prom_c=('p','mean')); r=e[e.n>=nmin].join(c); r['por_temp']=r.n_c/3; r['cuota_min']=1.05/r.real_c; return r.sort_values('prom',ascending=False)
pd.set_option('display.width',250); f=lambda r:(r.assign(prom=r.prom*100,real=r.real*100,real_c=r.real_c*100,prom_c=r.prom_c*100)).round(1).to_string(); G=['m','con','pos','ta3','ar3','mar']
print('6a. Rejilla del protocolo, partido entero: las 20 más probables'); r=tabla(G,200,[0]); print(f(r.head(20))); w=r.head(20); print('  conjunto: real en ciego',round((w.real_c*w.n_c).sum()/w.n_c.sum()*100,1),'prometido',round((w.prom*w.n_c).sum()/w.n_c.sum()*100,1))
for m in(60,70,80): r=tabla(G,200,[m]); print(f'6a. desde el {m}: las 8 más probables'); print(f(r.head(8)))
Q=B[(B.una==1)&B.valida&B.top&B.C2].copy(); Q['pg']=np.where(Q.pos.isin(['MCD','MC']),'medio',np.where(Q.pos.isin(['CEN','LAT']),'defensa','ataque')); Q['tr']=np.where(np.exp(Q.tasa)>=.25,'tasa ≥.25','tasa <.25'); Q['mg']=np.where(Q.gd>0,'gana','no gana'); Q['jj']=np.where(Q.jor.between(13,25),'j 13-25','otra j'); z_=[]
for m in [0]+MS:
    a=Q[Q.m==m]
    for n in range(0,4):
        for d in itertools.combinations(['pg','tr','ar3','jj']+(['mg'] if m else []),n):
            a_=a.assign(k='todas') if not d else a.assign(k=a[list(d)].agg(' + '.join,axis=1)); x=tabla('k',60,[m],a_); z_.append(x.reset_index().assign(m=m))
z_=pd.concat(z_).sort_values('prom',ascending=False); print('6b. Solo la jugada, partido entero'); print(f(z_[z_.m==0].head(20).set_index(['m','k']))); print('6b. Solo la jugada, en directo'); print(f(z_[z_.m>0].head(20).set_index(['m','k'])))
