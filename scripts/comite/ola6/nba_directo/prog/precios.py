"""Fotos de la escalera de Kalshi en cada momento. NO calcula ganancias. c1 = 1.ª vela cerrada ≥30 s tras la señal (decidir); c2 ≥90 s (comprar); c3 ≥210 s (prueba).
→ dat/fotos.parquet (una fila por mercado y momento)"""
import pandas as pd,numpy as np,gzip,json,glob
D='/home/user/ag_datos/ola6/nba_directo/'
K=pd.read_parquet(D+'dat/K.parquet'); K=K[K.res.isin(['yes','no'])]; AB={'GSW':'GS','NYK':'NY','SAS':'SA','NOP':'NO','UTA':'UTAH','WAS':'WSH'}; inv={v:k for k,v in AB.items()}
G=[]
for f in glob.glob(D+'tmp/espn_*.jsonl.gz'):
    for l in gzip.open(f,'rt'):
        r=json.loads(l[:l.index(',"k":')]+'}') if ',"k":' in l else json.loads(l)
        h,a=r['eq'].get('home'),r['eq'].get('away')
        if h and a and h['ab'] and a['ab']: G.append((int(r['id']),pd.Timestamp(r['t']).tz_convert('America/New_York').strftime('%y%b%d').upper()+inv.get(a['ab'],a['ab'])+inv.get(h['ab'],h['ab']),int(h['id']),h['ab']))
G=pd.DataFrame(G,columns=['id','ev','hid','hab']).drop_duplicates('ev'); K=K.merge(G,on='ev',how='left'); print('eventos sin partido',K[K.id.isna()].ev.nunique(),K[K.id.isna()].ev.unique()[:10]); K=K[K.id.notna()]; K['id']=K.id.astype(int)
T=pd.read_parquet(D+'dat/pred.parquet',columns=['id','m','w','f','ses','pts','fin','sh','sa']); T=T[T.id.isin(K.id)]
V=pd.read_parquet(D+'dat/V.parquet'); V=V[V.tid.isin(K.tid)].sort_values(['tid','ts']); ts,b,a,v=[V[c].values for c in ('ts','b','a','v')]; t_=V.tid.values; lo=dict(zip(*[x.tolist() for x in np.unique(t_,return_index=True)])); ids=np.unique(t_); hi=dict(zip(ids.tolist(),np.r_[[lo[i] for i in ids[1:].tolist()],len(t_)].tolist()))
K=K[K.tid.isin(lo)]; por={i:g for i,g in K.groupby('id')}; R=[]
for r in T[T.id.isin(por)].itertuples():
    cs=[-(-(r.w+d)//60)*60 for d in (30,90,210)]
    for k in por[r.id].itertuples():
        i,j=lo[k.tid],hi[k.tid]; tt=ts[i:j]; o=[r.id,r.m,k.s,k.ticker.split('-')[2],k.L,k.y,r.w]
        for c in cs:
            p=np.searchsorted(tt,c,side='right')-1
            o+= [b[i+p],a[i+p],c-tt[p]] if p>=0 else [np.nan,np.nan,np.nan]
        cv=np.cumsum(v[i:j]); q=lambda c:(cv[np.searchsorted(tt,c,side='right')-1] if np.searchsorted(tt,c,side='right')>0 else 0.)
        o+=[q(cs[1]),q(cs[1])-q(cs[1]-600),q(cs[1]+180)-q(cs[1]),cs[1]-r.w]; R.append(o)
F=pd.DataFrame(R,columns='id m s cod L y w b1 a1 e1 b2 a2 e2 b3 a3 e3 vol v10 vsig ret'.split()); F=F.merge(T[['id','m','f','ses','pts','fin','sh','sa']],on=['id','m']); F.to_parquet(D+'dat/fotos.parquet'); print(len(F),F.id.nunique())
x=F[F.s=='TOTAL']; print('liquidación = marcador',((x.fin>x.L)==(x.y==1)).mean())
# cobertura, sin ganancias
x=x[x.a2.notna()&x.b2.notna()&(x.b2>=1)&(x.a2<=99)]; x['mid']=(x.a2+x.b2)/2; x['h']=x.a2-x.b2; x['mes']=pd.to_datetime(x.f).dt.to_period('M')
c=x[(x.mid-50).abs()<=20]; c=c.loc[c.assign(d=(c.mid-50).abs()).groupby(['id','m']).d.idxmin()]
print('mercado central: horquilla y volumen'); print(c.groupby('m')[['h','vol','v10','vsig','ret']].describe(percentiles=[.25,.5,.75]).stack(0).round(1).to_string())
for lab,z in (('h≤3',c.h<=3),('h≤5',c.h<=5),('h≤5 y v10>0',(c.h<=5)&(c.v10>0))): print(lab); print(c[z].groupby(['mes','m']).id.nunique().unstack().to_string())
print('escalera: nº de mercados con horquilla ≤5',x[x.h<=5].groupby(['id','m']).size().groupby('m').describe().round(1).to_string())
y=F[(F.s=='TEAMTOTAL')&F.a2.notna()&(F.b2>=1)&(F.a2<=99)]; y['mid']=(y.a2+y.b2)/2; y['h']=y.a2-y.b2; print('equipo: partidos por momento con mercado central h≤5',y[(y.h<=5)&((y.mid-50).abs()<=15)].groupby('m').id.nunique().to_dict(),'con volumen 10 min',y[(y.h<=5)&((y.mid-50).abs()<=15)&(y.v10>0)].groupby('m').id.nunique().to_dict())
