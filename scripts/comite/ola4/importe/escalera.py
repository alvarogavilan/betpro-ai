"""Escalera y momento. Uso: escalera.py"""
import gzip,json,glob
from prueba import *
K=pd.read_pickle('K.pkl'); h=pd.read_pickle('desk.pkl').set_index('id')
ES=dict(viento=[(5,1.48,70),(3,1.60,64),(0,1.87,55)],arbitros=[(4,1.57,65),(2,1.70,60),(0,1.87,55)],pista=[(4,1.60,64),(2,1.72,59),(0,1.87,55)],descanso=[(4,1.49,69),(2,1.63,63),(0,1.86,55)],calor=[(2,1.43,72),(1,1.63,63),(0,1.90,54)],vuelo=[(2,1.44,72),(1,1.66,62),(0,1.91,54)],
 raro=[(2,1.47,70),(1,1.61,64),(0,1.80,57)],contra=[(2,1.45,71),(1,1.58,65),(0,1.75,59)],suma=[(2,1.48,70),(1,1.59,65),(0,1.78,58)],primavera=[(2,1.52,68),(1,1.64,63),(0,1.84,56)],cero=[(7,1.40,74),(3,1.60,65),(0,1.78,58)])
from importlib import util
AN=dict(viento=40,arbitros=462,pista=51,descanso=131,calor=114,raro=64,contra=107,suma=96,primavera=47,cero=45,vuelo=78)
def justo(r,k,lado):   # probabilidad de ganar con k puntos de margen, centrada en 50 % sin margen
    z=r*lado; z=z[~np.isnan(z)]; p=lambda k:((z+k)>0).sum()/((z+k)!=0).sum(); lo=lambda x:np.log(x/(1-x)); return 1/(1+np.exp(-(lo(p(k))-lo(p(0)))))
def ficha(u,dia,imp=50):
    d=pd.Series(u*imp).groupby(np.asarray(dia)).sum().sort_index(); c=d.cumsum(); dd=(c.cummax().clip(lower=0)-c).max(); m=d.groupby(pd.to_datetime(d.index).strftime('%Y-%m')).sum(); ne=np.asarray(u)<0; ra=mx=0
    for x in ne: ra=ra+1 if x else 0; mx=max(mx,ra)
    return dict(bache=dd,dias=100*(d>0).mean(),meses=100*(m>0).mean(),racha=mx)
S=[]
for m in ORD:
    g=T[T.m==m].sort_values(['dia','id']).reset_index(drop=True); g=g[g.post].reset_index(drop=True); L=g.lado.iat[0]; z=((g.pts-g.lin)*L).values
    if m=='descanso': z=np.where(g.real,g.id.map(h.z),z).astype(float)
    mar=2/1.909 if m=='descanso' else 2/g.q.mean()*1.0
    print(f'\n{m} (posterior, n {len(g)})')
    for k,qm,ac in ES[m]:
        p=justo(K[m],k,L); qr=1/(p*mar); w=(z+k>0); n=(z+k!=0); a=w.sum()/n.sum(); um=np.where(w,qm-1,np.where(n,-1.,0.)); ur=np.where(w,qr-1,np.where(n,-1.,0.)); f=ficha(um,g.dia); r=ficha(ur,g.dia); S.append(dict(m=m,k=k,qm=qm,qr=qr,ac=100*a,pru=ac,um=100*um.mean(),ur=100*ur.mean(),pr=100*(ac/100*qr-1),pm=100*(ac/100*qm-1),**r))
        print(f"  margen {k}: acierta {100*a:.0f} % (prudente {ac}) | cuota mínima {qm:.2f}: {100*um.mean():+.1f} % → {50*um.mean():+.2f} €/apuesta | precio de referencia {qr:.2f}: {100*ur.mean():+.1f} % → {50*ur.mean():+.2f} €, bache {r['bache']:.0f} €, racha {r['racha']}, días verdes {r['dias']:.0f} %, meses {r['meses']:.0f} %")
S=pd.DataFrame(S); S.to_pickle('esc.pkl'); S['pel']=S.groupby('m').cumcount().map({0:'segura',1:'media',2:'normal'}); S['n']=S.m.map(AN); S['eur']=S.ur/2*S.n
print('\nRESUMEN a precio de referencia (media de los once, peso por apuestas al año)'); 
for p,x in S.groupby('pel',sort=False): w=x.n/x.n.sum(); print(f"  {p:7s} acierta {(x.ac*w).sum():.0f} % · {(x.ur*w).sum():+.1f} % visto ({(x.ur*w).sum()/2:+.2f} € por apuesta de 50) · días verdes {(x.dias*w).sum():.0f} % · suma de baches {x.bache.sum():.0f} € · a la cuota mínima {(x.um*w).sum():+.1f} % · con el acierto prudente a cuota mínima {(x.pm*w).sum():+.1f} %")
print(S.pivot(index='m',columns='pel',values='bache').loc[ORD].round(0).to_string())
# descanso: peldaños a precio real de Kalshi, mismos partidos
d=h[h.sel&h.u0.notna()]; d=d.assign(cl=pd.to_datetime(d.fecha).dt.strftime('%Y-%m-%d'))
print('\nDescanso, compra real en Kalshi'); 
for k in range(7):
    x=d[d[f'u{k}'].notna()]; print(f'  margen {k}: {tx(roi(x[f"u{k}"],x.cl))} acierta {100*(x[f"g{k}"]>0).mean():.0f} % cuota {1/(x[f"p{k}"]+.07*x[f"p{k}"]*(1-x[f"p{k}"])).mean():.2f} | los mismos sin margen {tx(roi(x.u0,x.cl))}')
# MLB: peldaños a precio real de Kalshi (2026), 12 h antes
B=pd.read_pickle('/home/user/ag_datos/verano/mlb_b2.pkl'); J=T[T.m.isin(['calor','vuelo'])&(T.y>=2024)].set_index('id'); B=B[B.pk.isin(J.index)]; k_=lambda t,v,l:(str(t.tz_convert('America/New_York').date()),v+l); M={}; dup=set()
for i,t,v,l in zip(B.index,B.t,B.vis,B['loc']): q=k_(t,v,l); dup|={q} if q in M else set(); M[q]=i
R=[]
for f in sorted(glob.glob('/home/user/ag_datos/verano/verano__mlb_kalshi_*.gz')):
    for l in gzip.open(f,'rt'):
        r=json.loads(l); s=r['e'].split('-')[1]; q=(str(pd.Timestamp(r['t'],unit='s',tz='UTC').tz_convert('America/New_York').date()),s[11:])
        if q not in M or q in dup: continue
        g=B.loc[M[q]]; t0=g.t.timestamp(); 
        if abs(t0-r['t'])>5400: continue
        for hh in(12,18,6,3,1):
            o=[]
            for m in r['m']:
                v=[x for x in m['v'] if t0-(hh+6)*3600<x[0]<=t0-hh*3600 and x[1] and x[2]]
                if v and m['y'] in('yes','no'):
                    bi,a=float(v[-1][1]),float(v[-1][2])
                    if 0<bi<a<1 and a-bi<=.0601: o.append((m['k'],bi,a,m['y']=='yes'))
            if not o: continue
            c=min(o,key=lambda x:abs((x[1]+x[2])/2-.5))[0]
            for ka,bi,a,y in o:
                if 0<=c-ka<=3 and y==(g.runs>ka): R.append(dict(pk=g.pk,h=hh,k=c-ka,u=y/(a+.07*a*(1-a))-1,y=y,a=a,dia=g.fecha,m=J.m[g.pk]))
R=pd.DataFrame(R); print('\nMLB, compra real en Kalshi del Más (señales de calor y vuelo)',R.groupby('m').pk.nunique().to_dict())
for m in('calor','vuelo'):
    for hh in(12,3):
        x=R[(R.m==m)&(R.h==hh)]; ok=x[x.k==2].pk; x=x[x.pk.isin(ok)]; print(f'  {m} {hh} h, partidos con los tres peldaños:',' | '.join(f'margen {k:.0f}: {tx(roi(w.u,w.dia))} ac {100*w.y.mean():.0f} % cuota {1/(w.a+.07*w.a*(1-w.a)).mean():.2f}' for k,w in x.groupby('k') if k in(0,1,2)))
# momento: MLB apertura frente a cierre, mismos partidos, cuota real de los dos
print('\nMomento, mismos partidos con las dos cuotas reales')
for m in('calor','vuelo','raro','contra','suma'):
    x=T[(T.m==m)&T.real&T.qalt.between(1.5,2.6)&T.alt.notna()].copy(); z=(x.pts-x.alt)*x.lado; x['ua']=np.where(z>0,x.qalt-1,np.where(z<0,-1.,0.)); dd=x.u-x.ua
    for n,w in(('todo',x),('posterior',x[x.post])): e=roi((w.u-w.ua),w.cl); print(f'  {m:7s} {n:9s} apertura {tx(roi(w.u,w.cl))} | cierre {tx(roi(w.ua,w.cl))} | diferencia {e[1]:+.1f} z {e[2]:+.2f} | la línea se mueve {(w.alt-w.lin).mean():+.2f}')
