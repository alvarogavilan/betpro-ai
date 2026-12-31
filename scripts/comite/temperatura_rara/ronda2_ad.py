"""A y D. Uso: ronda2_ad.py <dir trara> <dir beis>"""
import sys,json,gzip,numpy as np,pandas as pd
T,B=sys.argv[1:3]; U=pd.read_pickle(T+'/uni_x.pkl'); OP={}
for y in range(2023,2027):
    for l in gzip.open(f'{B}/beisuni__{y}.jsonl.gz','rt'):
        g=json.loads(l)
        for o in g['od']:
            v=((o.get('op') or {}).get('under') or {}).get('decimal')
            if v and 1.5<v<2.6: OP.setdefault('u'+str(g['id']),{})[o['c']]=v
U['q']=[OP.get(i,{}).get(c,1.87) for i,c in zip(U.id,U.casa)]
def liq(d,l,q): z=l-d.pts; return pd.Series(np.where(l.isna(),np.nan,np.where(z>0,q-1,np.where(z<0,-1.,0))),d.index)
def tx(u): u=u.dropna(); n=len(u); return f'n {n:4d} ac {(u>0).sum()/max((u!=0).sum(),1)*100:4.1f}% ROI {u.mean()*100:+5.1f}% z {u.mean()/(u.std()/n**.5):+.2f}' if n>9 else f'n {n}'
def zd(u,d): h=pd.DataFrame({'u':u,'d':d}).groupby('d').u.agg(['sum','count']); r=h['sum'].sum()/h['count'].sum(); return round(r/(np.sqrt(((h['sum']-r*h['count'])**2).sum())/h['count'].sum()),2)
U['u']=liq(U,U.ap,U.q); F=U[U.u.notna()&U.x.notna()].copy(); rg=np.random.default_rng(3)
def ficha(n,k):
    S=F[k]; g=S.groupby('d').u.sum().sort_values(ascending=False); zo=S.lat.div(4).round().astype(str)+S.lon.div(6).round().astype(str); best=S.u.groupby(zo).sum().idxmax(); print(f'\n### {n}\n total {tx(S.u)} · z por día {zd(S.u,S.d)} · días {len(g)}, verdes {(g>0).sum()}, máx/día {S.groupby("d").size().max()}'); print(' años',{y:tx(a) for y,a in S.u.groupby(S.y)}); print(' sin 5 mejores días',tx(S.u[~S.d.isin(g.index[:5])]),'| sin mejor zona',tx(S.u[zo!=best]),'| una carrera peor',tx(liq(S,S.ap-1,S.q)),'| >10 °C',tx(S.u[S.Tf>10]),'| ≤10 °C',tx(S.u[S.Tf<=10])); print(' por mes',{a:tx(b) for a,b in S.u.groupby(S.d.str[5:7])})
    m=F.groupby([F.y,F.d.str[5:7]]).ngroup().values; u=F.u.values; kk=k.values; ix=[np.where(m==i)[0] for i in np.unique(m)]; c=[sum(u[rg.choice(i,kk[i].sum(),replace=False)].sum() for i in ix)/kk.sum() for _ in range(2000)]; print(' azar: media',round(np.mean(c)*100,1),'% · supera',round(np.mean(np.array(c)>=S.u.mean())*100,2),'%')
    ba=np.floor(S.ap-.5)+.5; print(' escalera',{f'+{p}':(round((S.pts<ba+p).mean()*100,1),round((F.pts<np.floor(F.ap-.5)+.5+p).mean()*100,1)) for p in range(4)})
ficha('A. −5 a −7,8 °C',(F.x<=-5)&(F.x>-7.8)); ficha('informativo: ≤ −5',F.x<=-5)
Z=U[U.x.notna()&U.qh.notna()&U.qa.notna()&(U.qh!=U.qa)&(U.ph!=U.pa)].copy(); dog=Z.qh>Z.qa; Z['v']=np.where(np.where(dog,Z.ph>Z.pa,Z.pa>Z.ph),np.where(dog,Z.qh,Z.qa)-1,-1.); k=Z.x<=-7.8; print('\n### D no favorito',tx(Z.v[k]),'| todos',tx(Z.v),'| años',{y:tx(a) for y,a in Z.v[k].groupby(Z.y[k])},'| ≤ −5',tx(Z.v[Z.x<=-5]))
