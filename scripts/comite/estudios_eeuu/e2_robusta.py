from comun import *
import warnings; warnings.filterwarnings('ignore'); rng=np.random.default_rng(1)
c=cfb(); amb=c.fh|c.fa; c['I']=(c['T']-c.H.abs())/2; B=pd.read_pickle(AD+'mapa/base.pkl'); B=B[B.liga=='college-football'].set_index('id'); B=B[~B.index.duplicated()]
gid=c.gid.astype(str); print('cruce con mapa',gid.isin(B.index)[c.temp>=2020].mean().round(3)); c['ap'],c['bt'],c['bs'],c['btipo']=[gid.map(B[k]) for k in('toap','to','sp','cto')]
S=c[(c.I<=7)&amb&c.uO.notna()]; P3=S.temp>=2020; f=lambda x,q=None:pago((x-0).values.astype(float),q if q is not None else np.full(len(x),1.909))
def ln(n,u,D): print(f'{n:60s}',tx(inf(u,D)))
for et,m in(('2006-19',S.temp<2020),('2020-26',P3)):
    s=S[m]; print('=====',et); ln('base',s.uO,s.D); print('  línea usada − mediana de casas:',(s['T']-s.ctot).describe().round(2).to_dict()); print('  línea usada − apertura:',(s['T']-s.ap).describe().round(2).to_dict())
    ln('1a mediana de casas (ctot), selección con ella',(lambda k:pd.Series(f(k.pts-k.ctot),index=k.index))(k:=c[((c.ctot-c.chl.abs())/2<=7)&amb&((c.temp<2020) if et[2:4]=='06' else (c.temp>=2020))]),k.D)
    k=c[((c.ap-c.H.abs())/2<=7)&amb&c.ap.notna()&(c.temp>=2020)] if et[2:4]=='20' else c[:0]
    if len(k): ln('1b apertura (selección y precio)',pd.Series(f(k.pts-k.ap),index=k.index),k.D)
    mx=s[['T','ctot','ap','tmax','bt']].max(axis=1); ln('1c la línea más alta de todas',pd.Series(f(s.pts-mx),index=s.index),s.D)
    k=c[amb&((c.temp<2020) if et[2:4]=='06' else (c.temp>=2020))]
    for z in(4,5,6,7,8,9,10,12): ln(f'2 I≤{z}',k.uO[k.I<=z],k.D)
    ln('  tramo 7<I≤10',k.uO[(k.I>7)&(k.I<=10)],k.D)
    for d in(.5,1,2): ln(f'3 línea {d} peor',pd.Series(pago((s.pts-s['T']-d).values,s.q1o.values),index=s.index),s.D)
    ln('3 cuota 3 % peor',pd.Series(pago((s.pts-s['T']).values,s.q1o.values*.97),index=s.index),s.D)
    for k_,n in(('D',3),('sid',3),('temp',2),('h',5)): x=s.uO.groupby(s[k_]).sum().nlargest(n).index; y=s[~s[k_].isin(x)]; ln(f'4 sin los {n} mejores: {k_}',y.uO,y.D)
    k=c[amb&((c.temp<2020) if et[2:4]=='06' else (c.temp>=2020))&c.uO.notna()]
    ln('5a hándicap ≥ 28 e I > 7',k.uO[(k.H.abs()>=28)&(k.I>7)],k.D); ln('5b total ≤ 45 y |hcp| < 20',k.uO[(k['T']<=45)&(k.H.abs()<20)],k.D); ln('   hándicap ≥ 28 e I ≤ 7',k.uO[(k.H.abs()>=28)&(k.I<=7)],k.D); ln('   todos los partidos',k.uO,k.D)
    n=s.groupby('temp').size(); R=np.array([np.concatenate([rng.choice(k.uO[k.temp==y].values,q) for y,q in n.items()]).mean() for _ in range(1000)]); kk=k[k.H.abs()>=21]; R2=np.array([np.concatenate([rng.choice(kk.uO[kk.temp==y].values,q) for y,q in n.items()]).mean() for _ in range(1000)]); print('  azar misma temporada ≥ real:',(R>=s.uO.mean()).mean(),'| entre favoritos ≥ 21:',(R2>=s.uO.mean()).mean())
    d=np.where(s.H<0,s.pa,s.ph); fv=np.where(s.H<0,s.ph,s.pa); print('6 débil: real',d.mean().round(2),'línea',s.I.mean().round(2),'| favorito: real',fv.mean().round(2),'línea',((s['T']+s.H.abs())/2).mean().round(2),'| débil a cero',(d==0).mean().round(3))
    for nn,m2 in(('FBS-FBS',s.fh&s.fa),('FBS-FCS',s.fh!=s.fa)): ln('7 '+nn,s.uO[m2],s.D)
k=c[~c.fh&~c.fa&(c.I<=7)]; ln('7 FCS-FCS u otros (nuevo) 2020-26',k.uO[k.temp>=2020],k.D); print(' ',' '.join(f'{y}:{100*z.mean():+.0f}({len(z)})' for y,z in k.uO.dropna().groupby(k.temp)))
s=S[P3&S.dtot.notna()&S.dqo.between(1.5,2.5)]; ln('8 solo cuota real de casa',s.uO,s.D); print('  casa',s.book.value_counts().head(5).to_dict(),'cuota media',s.dqo.mean().round(3),'casas mapa',s.btipo.value_counts().to_dict())
s=S[S.temp>=2025]; print(s[['D','noml','nomv','T','ctot','ap','H','I','ph','pa','dqo']].tail(14).to_string())
