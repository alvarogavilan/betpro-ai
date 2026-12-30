"""Anexo 1. Uso: anexo.py <dir trara> <dir beis>"""
import sys,json,gzip,numpy as np,pandas as pd
T,B=sys.argv[1:3]; U=pd.read_pickle(T+'/uni_x.pkl'); OP={}; ES={}
for y in range(2023,2027):
    for l in gzip.open(f'{B}/beisuni__{y}.jsonl.gz','rt'):
        g=json.loads(l); 
        for o in g['od']:
            v=((o.get('op') or {}).get('under') or {}).get('decimal'); w=((o.get('op') or {}).get('over') or {}).get('decimal')
            if v and 1.5<v<2.6: OP.setdefault('u'+str(g['id']),{})[o['c']]=(v,w)
U['qop']=[OP.get(i,{}).get(c,(np.nan,0))[0] for i,c in zip(U.id,U.casa)]
def liq(d,l,q): z=l-d.pts; return pd.Series(np.where(l.isna()|pd.isna(q),np.nan,np.where(z>0,q-1,np.where(z<0,-1.,0))),d.index)
def tx(u): u=u.dropna(); n=len(u); return f'n {n:4d} ac {(u>0).sum()/max((u!=0).sum(),1)*100:4.1f}% ROI {u.mean()*100:+5.1f}% z {u.mean()/(u.std()/n**.5):+.2f}' if n>9 else f'n {n}'
def zdia(u,d): h=pd.DataFrame({'u':u,'d':d}).dropna().groupby('d').u.agg(['sum','count']); r=h['sum'].sum()/h['count'].sum(); return r/(np.sqrt(((h['sum']-r*h['count'])**2).sum())/h['count'].sum()),len(h)
U['u']=liq(U,U.ap,U.qop.fillna(1.87)); F=U[U.u.notna()&U.x.notna()].copy(); k=F.x<=-7.8; S=F[k]; dd=lambda d:d.d
print('cuota de apertura real en',round(S.qop.notna().mean(),3),'media',round(S.qop.mean(),3),'casas',S.casa.value_counts().to_dict())
print('1. cuota real',tx(S.u)); print('2. z por día',tuple(round(v,2) for v in zdia(S.u,S.d)),'| por día y estado aproximado',tuple(round(v,2) for v in zdia(S.u,S.d+'_'+S.lon.div(8).round().astype(str)+'_'+S.lat.div(6).round().astype(str))))
a=S.Tf>10; print('3. previsión > 10 °C (nuevos)',tx(S.u[a]),'z día',round(zdia(S.u[a],S.d[a])[0],2),'| ≤ 10 °C',tx(S.u[~a])); fr=F.Tf<=10; print('   ≤ 10 °C y NO raro',tx(F.u[fr&~k]),'| ≤ 10 °C todos',tx(F.u[fr]),'| cualquiera de las dos',tx(F.u[fr|k]))
g=S.groupby('d').u.sum().sort_values(ascending=False); print('4. sin los 5 mejores días',tx(S.u[~S.d.isin(g.index[:5])]),'| días',len(g),'en verde',(g>0).sum(),'en rojo',(g<0).sum()); z=S.assign(z=S.lat.div(4).round().astype(str)+S.lon.div(6).round().astype(str)).groupby('z').u.sum().sort_values(); print('   sin la mejor zona',tx(S.u[(S.lat.div(4).round().astype(str)+S.lon.div(6).round().astype(str))!=z.index[-1]]))
rg=np.random.default_rng(3); m=F.groupby([F.y,F.d.str[5:7]]).ngroup().values; u=F.u.values; kk=k.values; idx=[np.where(m==i)[0] for i in np.unique(m)]; c=[]
for _ in range(2000):
    s=0
    for i in idx: s+=u[rg.choice(i,kk[i].sum(),replace=False)].sum()
    c.append(s/kk.sum())
print('5. azar: media',round(np.mean(c)*100,1),'% · supera al real',round(np.mean(np.array(c)>=S.u.mean())*100,2),'%')
q=S.qop.fillna(1.87); print('6. una carrera peor',tx(liq(S,S.ap-1,q)),'| media peor',tx(liq(S,S.ap-.5,q)))
print('\ninformativo\n escalera',{f'+{p}':round((S.pts<S.ap+p).sum()/(S.pts!=S.ap+p).sum()*100,1) for p in(0,1,2,3,4)}); print(' por mes',{a:tx(b) for a,b in S.u.groupby(S.d.str[5:7])}); print(' línea final',tx(liq(S,S.cl.fillna(S.to),q)),'| la línea baja',round((S.cl-S.ap).mean(),2)); S2=S.assign(fu=np.hypot(*np.array([json.load(open(T+'/gfs.json'))[i][1:] for i in S.id]).T)); print(' viento ≥10 mph',tx(S2.u[S2.fu>=10]),'| <10',tx(S2.u[S2.fu<10])); print(' 9 entradas',tx(S.u[S.per>=9]),'| cortados',tx(S.u[S.per<9])); print(' carreras − apertura',round((S.pts-S.ap).mean(),2),'| todos',round((F.pts-F.ap).mean(),2)); print(' línea ≥13',tx(S.u[S.ap>=13]),'| <13',tx(S.u[S.ap<13]))
