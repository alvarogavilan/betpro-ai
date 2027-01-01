import sys,os,json,gzip,numpy as np,pandas as pd; from datetime import timezone; sys.path.insert(0,'/home/user/betpro-ai/scripts/comite/mercados_nicho'); from calendario_asia import EST,kbo_partidos,npb_partidos
A='/home/user/ag_datos/asia/'; P=[]
for lg in('kbo','npb'):
    for l in gzip.open(A+lg+'_crudo.jsonl.gz','rt'):
        d=json.loads(l); P+=kbo_partidos(d['y'],d['js']) if lg=='kbo' else npb_partidos(d['y'],d['html'])
D=pd.DataFrame(P); D=D[D.cl.notna()&D.est.notna()].drop_duplicates(['t','loc','vis']); D['y']=D.t.map(lambda t:t.year); D['R']=(D.cl+D.cv).astype(float); D['u']=pd.to_datetime(D.t.map(lambda t:t.astimezone(timezone.utc).replace(minute=0,tzinfo=None))); D['ab']=D.est.map(lambda e:EST[e]['techo']=='abierto'); D=D.sort_values('t').reset_index(drop=True)
D['T']=D['Ta']=D['wu']=D['wv']=np.nan
for e,g in D.groupby('est'):
    f=A+f'meteo_{e}.json.gz'
    if not os.path.exists(f): continue
    m=json.load(gzip.open(f,'rt')); T=pd.Series(np.array(m['temperature_2m'],float)).rolling(3).mean().shift(-2).values; w=np.array(m['wind_speed_10m'],float); r=np.radians(np.array(m['wind_direction_10m'],float)); U=pd.Series(-w*np.sin(r)).rolling(3).mean().shift(-2).values; V=pd.Series(-w*np.cos(r)).rolling(3).mean().shift(-2).values
    t0=pd.Timestamp(m['time'][0]); i=((g.u-t0).dt.total_seconds()//3600).astype(int).values; n=len(T); off=np.array([a*8766+b*24 for a in range(-12,13) for b in range(-12,13,3)]); hh=pd.to_datetime(m['time']).hour.values; yy=pd.to_datetime(m['time']).year.values
    for k,j in zip(g.index,i):
        if j>=n: continue
        q=j+off; q=q-((q-j)%24); q=q[(q>=0)&(q<n)]; q=q[yy[q]!=yy[j]]; D.loc[k,['T','Ta','wu','wv']]=[T[j],T[j]-np.nanmean(T[q]),U[j]-np.nanmean(U[q]),V[j]-np.nanmean(V[q])]
# esperado: media de liga y año + estadio + equipos en 60 días
D['b']=D.R-D.groupby(['liga','y']).R.transform('mean'); g=D.groupby('est').b; D['pk']=(g.transform('sum')-D.b)/(g.transform('count')+50); D['c']=D.b-D.pk; H={}; eq=np.zeros(len(D))
for k,a in enumerate(zip(D.t,D['loc'],D.vis,D.c,D.liga)):
    t,l,v,c,lg=a; s=0
    for x in(l,v): z=[q for d,q in H.get((lg,x),[])[-60:] if (t-d).days<=60]; s+=sum(z)/(len(z)+40)
    eq[k]=s
    for x in(l,v): H.setdefault((lg,x),[]).append((t,c))
D['res']=D.c-eq; D.to_pickle(A+'asia.pkl'); O=D[D.ab&D.Ta.notna()]; print('partidos',len(D),'abiertos con tiempo',len(O),'desv. rareza °C',O.Ta.std().round(2),'viento km/h',O.wu.std().round(1),O.wv.std().round(1))
z=lambda s:f'{s.mean():+.2f} z {s.mean()/s.std()*len(s)**.5:+.1f} n {len(s)}'
B=[-99,-6,-4,-2,2,4,6,99]
for nom,E in(('abiertos',O),('cúpulas',D[~D.ab&D.Ta.notna()])):
    for a,b in zip(B,B[1:]): x=E[(E.Ta>a)&(E.Ta<=b)]; print(nom,f'{a:4d} a {b:3d} |',' | '.join(z(x[(x.y>=p)&(x.y<=q)].res) for p,q in((2015,2020),(2021,2025)) if ((x.y>=p)&(x.y<=q)).sum()>9))
    w=E.y<=2025; print(nom,'carreras por °C raro',np.polyfit(E.Ta[w],E.res[w],1)[0].round(3),'z',(np.corrcoef(E.Ta[w],E.res[w])[0,1]*w.sum()**.5).round(1))
# viento: eje aprendido
pr=pd.Series(np.nan,O.index)
for e,g in O.groupby('est'):
    a=g[g.y<=2020]
    if len(a)<150: continue
    X=np.c_[a.wu,a.wv,a.Ta,np.ones(len(a))]; c=np.linalg.solve(X.T@X+np.diag([3e4,3e4,0,0]),X.T@a.res); pr[g.index]=c[0]*g.wu+c[1]*g.wv
t=O[(O.y>2020)&(O.y<=2025)&pr.notna()]; p=pr[t.index]; print('viento, eje aprendido: correlación en 2021-25',np.corrcoef(p,t.res)[0,1].round(3),'z',(np.corrcoef(p,t.res)[0,1]*len(t)**.5).round(1)); [print('  previsto',n,z(t.res[m])) for n,m in(('alto',p>=p.quantile(.95)),('bajo',p<=p.quantile(.05)))]
