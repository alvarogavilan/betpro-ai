import json,re;src=open('/home/user/ag_datos/ola5/esoccer/prog/diciembre.py').read()
import numpy as np,pandas as pd
from scipy.stats import skellam
exec(src[src.index('def indice'):src.index('def informe')])
D='/home/user/ag_datos/ola5/esoccer/';e=pd.read_pickle(D+'datos/e.pkl');rng=np.random.default_rng(3)
# barajado en diciembre
q=e[(e.ori==1)&(e.g>=0)];r=(q.E-q.p).values;hi=(q.g>=2).values;ob=r[hi].mean()-r[~hi].mean();dd=pd.factorize(q.dia)[0];o=np.argsort(dd,kind='stable');c=0
for _ in range(1000):
    z=r.copy();z[o]=r[np.lexsort((rng.random(len(r)),dd))];c+=(z[hi].mean()-z[~hi].mean())>=ob
print('barajado dic: diferencia %.3f, iguales o mayores %d de 1000'%(ob,c))
# al descanso por índice (2026 ene-jul, índice móvil, cortes de 2025)
m=pd.read_pickle('/home/user/ag_datos/esoccer/m.pkl').sort_values(['date','id']);m['t']=pd.to_datetime(m.date,utc=True).map(lambda v:int(v.timestamp()));m['h']=m.player1_nick.str.lower();m['a']=m.player2_nick.str.lower()
j=e[e.ori==0].merge(m[['t','h','a','ht_p1','ht_p2']].drop_duplicates(['t','h','a']),on=['t','h','a']);j['hd']=(j.ht_p1-j.ht_p2);j['p2']=skellam.pmf(-j.hd,j.l1/2,j.l2/2);j['ha']=j.hd.abs();j['b2']=(((j.GH-j.ht_p1)>0)&((j.GA-j.ht_p2)>0))*1.
t=j[(j.g>=0)&(j.N>=30)&(j.ha<=2)&(j.ep.isin(['2025','2026 ene-jul']))].groupby(['ha','g','ep']).agg(n=('E','size'),real=('E','mean'),pois=('p2','mean'));t['exc']=t.real/t.pois;t['min5']=1.05/t.real;print('AL DESCANSO empate final según índice');print(t.round(3).to_string())
# por igualdad y goles, índice alto, antes del saque
z=e[(e.g>=2)&(e.ep.isin(['2025','2026 ene-jul','2026 dic']))&(e.N>=30)].copy();z['gol']=pd.cut(z.mu,[0,5,5.5,6,6.5,20]);z['dif']=pd.cut((z.l1-z.l2).abs(),[-1,.5,1,1.5,9]);
for k in('gol','dif'): w=z.groupby(k,observed=True).agg(n=('E','size'),real=('E','mean'),pois=('p','mean'),par=('par2','mean'));w['min5']=1.05/w.real;print(w.round(3).to_string())
print('por trimestre índice alto (g>=2)');z=e[e.g>=2];z=z.assign(tr=pd.PeriodIndex(z.dia,freq='Q').astype(str));print(z.groupby('tr').agg(n=('E','size'),real=('E','mean'),pois=('p','mean'),par=('par2','mean')).round(3).T.to_string())
# Más/Menos con cuota real en diciembre, índice alto (informativo)
d=pd.read_pickle('/home/user/ag_datos/esoccer/d2.pkl')[['t','h','a','src','o','u','R','L']];w=e[(e.ori==1)&(e.g>=2)][['t','h','a','src']].merge(d,on=['t','h','a','src']);w=w[w.L.notna()]
for n,g in (('más',np.where(w.R>w.L,w.o-1,np.where(w.R==w.L,0,-1))),('menos',np.where(w.R<w.L,w.u-1,np.where(w.R==w.L,0,-1)))): print('cuota real dic',n,len(w),'ROI %.1f%% z %.2f'%(100*g.mean(),g.mean()/g.std()*len(g)**.5))
# índice congelado a 1/01/2027: último año
a=e[(e.N>=30)&(e.dia>='2026-01-01')];ix,bs=indice(a);nu=e[(e.ori==1)];act=pd.concat([nu.h,nu.a]).value_counts();T=pd.DataFrame(dict(i=ix,dic=act)).dropna().sort_values('i',ascending=False);T=T[T.dic>=20];print('base',round(bs,3),'activos',len(T));print(T.head(14).round(2).T.to_string());
json.dump(dict(regla='media de los dos indices >= 1.379 (alto) o >= 1.469 (muy alto); Battle 8 min; partidos desde 2027-01-02',base=float(bs),indice={k:round(float(v),4) for k,v in ix.items()}),open(D+'indice_congelado_20270101.json','w'))
f=nu.assign(i=(nu.h.map(ix)+nu.a.map(ix))/2);print('partidos/día ≥1,379:',round((f.i>=1.379).sum()/nu.dia.nunique(),1),' ≥1,469:',round((f.i>=1.469).sum()/nu.dia.nunique(),1),'(solo partidos con goles por jugador)')
