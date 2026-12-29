"""Estudio A: fútbol de verano y americano, tiempo previsto, altitud y viaje. Uso: python3 fut_analisis.py <dir datos> [--ciego]"""
import sys,os,json,gzip,glob,numpy as np,pandas as pd,warnings; warnings.filterwarnings('ignore')
A=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,A); from fut_base import *
D=sys.argv[1]; d=carga(D); S=json.load(open(A+'/sedes_ok.json')); W={}; EL={}
for f in glob.glob(D+'/verano__futt_*.json.gz'): J_=json.load(gzip.open(f,'rt')); W.update(J_['t']); EL.update(J_['el'])
[S.__setitem__(k,list(x)) for k,x in zip(d.k,d.xy) if x]; S={k:v[:2]+[EL.get(k,np.nan) if EL.get(k) is not None else np.nan] for k,v in S.items()}; xy=d.k.map(lambda k:S.get(k))
for i,c in enumerate(('la','lo','el')): d[c]=[x[i] if x else np.nan for x in xy]
m=lambda v,f:[(lambda q:f([x for x in q if x is not None]) if q and any(x is not None for x in q) else np.nan)((W.get(i) or {}).get(v)) for i in d.id]
d['T'],d['ST'],d['ro'],d['ll'],d['vi'],d['ra']=m('temperature_2m',np.mean),m('apparent_temperature',np.mean),m('dew_point_2m',np.mean),m('precipitation',lambda q:sum(q[-2:])),m('wind_speed_10m',np.mean),m('wind_gusts_10m',max)
d.loc[d.techo,['T','ST','ro','ll','vi','ra']]=np.nan   # estadios con techo
casa=d[~d.neu&d.la.notna()].groupby('h').k.agg(lambda s:s.value_counts().index[0]); v=d.a.map(casa).map(lambda k:S.get(k) if isinstance(k,str) else None)
la,lo,ea=[np.array([x[i] if x else np.nan for x in v]) for i in range(3)]; r=np.radians; h=np.sin(r(d.la-la)/2)**2+np.cos(r(d.la))*np.cos(r(la))*np.sin(r(d.lo-lo)/2)**2; d['km']=12742*np.arcsin(np.sqrt(h)); d['ea']=ea
L=pd.concat([d[['t','h','id']].rename(columns={'h':'e'}),d[['t','a','id']].rename(columns={'a':'e'})]).sort_values('t'); L['de']=L.groupby('e').t.diff().dt.total_seconds()/86400; de=L.set_index(['id','e']).de; de=de[~de.index.duplicated()]
d['dh']=de.reindex(list(zip(d.id,d.h))).values; d['da']=de.reindex(list(zip(d.id,d.a))).values
H={}; cl=[]
for e,a,t in zip(d.h,d.a,d['T']):
    x=H.get(a,[]); cl.append(np.mean(x[-40:]) if len(x)>=8 else np.nan)
    if t==t: H.setdefault(e,[]).append(t)
d['cl']=d['T']-np.array(cl)
d['uM']=liq(d.g-d.to,d.qo); d['um']=liq(d.to-d.g,d.qu); d['uH']=liq(d.gh-d.ga+d.sp,d.qh); d['aM']=liq(d.g-d.ato,d.aqo); d['am']=liq(d.ato-d.g,d.aqu)
from scipy.stats import poisson; gl=np.arange(.3,6,.02); T={}
def lam(to,p):
    k=(to,round(p,3))
    if k not in T: T[k]=gl[np.argmin(abs(1-poisson.cdf(np.floor(to),gl)-p))] if to%1==.5 else np.nan
    return T[k]
d['z']=d.g-[lam(a,b/(a2+b)) if a==a else np.nan for a,a2,b in zip(d.to,d.qo,d.qu)]
d['f']=np.where(d.t<'2024-07-01',1,np.where(d.t<'2025-08-01',2,3)); d['mes']=d.t.dt.month
if __name__=='__main__':
    print('con total',d.to.notna().sum(),'con tiempo',(d.to.notna()&d['T'].notna()).sum(),'por fase',d[d.to.notna()].groupby('f').size().to_dict()); e=d[d.f<3]
    print('efecto en goles frente a la línea (fases 1 y 2, regresión simple):')
    for c in('vi','ra','ll','T','ST','ro','km','cl'):
        q=e[[c,'z']].dropna(); b=np.polyfit(q[c],q.z,1)[0]; print(f'  {c}: {b:+.4f} por unidad, t {b/(q.z.std()/q[c].std()/len(q)**.5):+.2f}, n {len(q)}')
    def inf(u): u=pd.Series(u).dropna(); return (len(u),100*u.mean(),u.mean()/(u.std()/len(u)**.5)) if len(u)>=10 else (len(u),0,0)
    tx=lambda x:f'n {x[0]:5d} {x[1]:+5.1f}% z {x[2]:+.2f}'
    for u in('uM','um','uH'): print('base',u,*[tx(inf(d[d.f==f][u])) for f in(1,2)])
    alt=lambda x:(d.el>=x)&(d.ea<1000); V=[]
    for x in(20,25,30): V.append((f'viento ≥{x}',d.vi>=x,['um']))
    for x in(2,4,8): V.append((f'lluvia ≥{x}',d.ll>=x,['uM']))
    for x in(30,33): V.append((f'calor ≥{x}',d['T']>=x,['um','uM']))
    for x in(32,36): V.append((f'sensación ≥{x}',d.ST>=x,['um','uM']))
    V+=[('frío ≤5',d['T']<=5,['um','uM']),('rocío ≥22',d.ro>=22,['um','uM']),('altitud ≥2000, visita <1000',alt(2000),['uM','um','uH']),('altitud ≥1500, visita <1000',alt(1500),['uM','um','uH'])]
    for x in(2000,3000): V.append((f'viaje ≥{x} km',d.km>=x,['um','uM','uH']))
    V+=[('viaje ≥1500 y ≤4 días',(d.km>=1500)&(d.da<=4),['uH','uM']),('10° más que en su casa',d.cl>=10,['uH','uM','um']),('10° menos que en su casa',d.cl<=-10,['uH','uM','um']),('los dos ≤3 días',(d.dh<=3.3)&(d.da<=3.3),['uM','um'])]
    n=0; P=[]
    for nom,s,us in V:
        for u in us:
            n+=1; a=[inf(d[s&(d.f==f)][u]) for f in(1,2)]; ok=all(x[0]>=30 and x[1]>0 and x[2]>1 for x in a); P+=[(nom,s,u)]*ok; print(f'{nom:30s} {u}',*map(tx,a),'  verano',tx(inf(d[s&(d.f<3)&d.mes.between(6,8)][u])),'  <<< PASA' if ok else '')
    print('variantes',n,'pasan',len(P),'(azar ~',round(n*.025,1),')')
    print('A2 apertura (ELEGIR en dos mitades): movimiento de la línea y rendimiento'); mid=d[(d.f==2)&d.ato.notna()].t.quantile(.5); g1,g2=(d.f==2)&(d.t<mid),(d.f==2)&(d.t>=mid); po=lambda a,b:b/(a+b); mv=np.where(d.to==d.ato,po(d.qo,d.qu)-po(d.aqo,d.aqu),np.nan); d['mv']=mv; print('  prob. de Más, cierre − apertura (misma línea): todos',round(np.nanmean(mv[d.f==2]),4))
    for nom,s,u in(('viento ≥20',d.vi>=20,'am'),('viento ≥25',d.vi>=25,'am'),('viento ≥30',d.vi>=30,'am'),('lluvia ≥2',d.ll>=2,'aM'),('lluvia ≥4',d.ll>=4,'aM'),('lluvia ≥8',d.ll>=8,'aM'),('calor ≥30',d['T']>=30,'am'),('calor ≥30',d['T']>=30,'aM'),('calor ≥33',d['T']>=33,'am'),('calor ≥33',d['T']>=33,'aM')):
        a=[inf(d[s&g][u]) for g in(g1,g2)]; ok=all(x[0]>=30 and x[1]>0 and x[2]>1 for x in a); P+=[(nom+' (apertura)',s,u)]*ok; print(f'  {nom:12s} {u} mov {np.nanmean(mv[s&(d.f==2)]):+.4f}',*map(tx,a),'<<< PASA' if ok else '')
    if '--ciego' in sys.argv:
        for nom,s,u in P: q=d[s&(d.f==3)]; print('CIEGO',nom,u,tx(inf(q[u])),{int(y):tx(inf(z[u])) for y,z in q.groupby(q.t.dt.year)},'verano',tx(inf(q[q.mes.between(6,8)][u])))
