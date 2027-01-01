"""Examen (PROTOCOLO.md). Uso: examen.py <p.pkl> <obs.pkl> [ciego: claves que pasan, p. ej. mlb:viento]"""
import sys,numpy as np,pandas as pd
D=pd.read_pickle(sys.argv[1]).dropna(subset=['lat','lon']); Q=pd.read_pickle(sys.argv[2]); PASAN=sys.argv[3:]
D['ano']=D.t.dt.year
def carga():
    q=Q.merge(D[['dep','id','campo','ano']],on=['dep','id']); q=q[q.km<25]; n=D.groupby(['dep','campo','ano']).size().rename('n'); c=q.groupby(['dep','campo','ano','est']).agg(k=('ou','count'),kt=('oT','count'),km=('km','first')).reset_index().join(n,on=['dep','campo','ano']); c=c[(c.k>=.7*c.n)&(c.kt>=.7*c.n)].sort_values('km').drop_duplicates(['dep','campo','ano'])
    X=D.merge(q.merge(c[['dep','campo','ano','est']],on=['dep','campo','ano','est']).drop(columns=['campo','ano']),on=['dep','id'],how='left').sort_values('t').reset_index(drop=True)
    X['fr']=((X.t.dt.hour+X.t.dt.minute/60+X.lon/15)%24<17.5).astype(int); X['dia']=(X.t-pd.Timedelta(hours=8)).dt.date; a=np.radians(X.az); am=X.dep.isin(['nfl','cfb'])
    f=lambda u,v,w:np.where(am,w,u*np.sin(a)+v*np.cos(a))
    X['fW']=f(X.u,X.v,np.hypot(X.u,X.v)); X['oW']=f(X.ou,X.ov,X.ow); X['pW']=f(X.pu,X.pv,X.pw); X['fT']=X.Tp
    for n,o,p in(('SW','oW','fW'),('ST','oT','fT'),('PW','pW','fW'),('PT','pT','fT')): X[n],X[n+'n']=sesgo(X,X[o]-X[p])
    return X
def sesgo(X,r):
    """resta lo de costumbre: solo días anteriores, mismo modelo, campo y franja, encogido (peso 10) a la media general anterior"""
    x=X[['dep','mod','campo','fr','dia']].copy(); x['r']=r; x=x[x.r.notna()]; d=x.groupby(['dep','mod','fr','dia']).r.agg(['sum','count']); g=d.groupby(level=[0,1,2]).cumsum()-d; g=(g['sum']/g['count'].where(g['count']>=20)).rename('g')
    e=x.groupby(['dep','mod','campo','fr','dia']).r.agg(['sum','count']); ea=(e.groupby(level=[0,1,2,3]).cumsum()-e).rename(columns={'sum':'s','count':'n'}); e2=x.groupby(['dep','mod','campo','dia']).size(); nn=(e2.groupby(level=[0,1,2]).cumsum()-e2).rename('nn')
    x=x.join(g,on=['dep','mod','fr','dia']).join(ea,on=['dep','mod','campo','fr','dia']).join(nn,on=['dep','mod','campo','dia']); s=x.r-(x.s+10*x.g)/(x.n+10); mi=np.where(x.dep=='uni',5,10); s=s.where(x.nn>=mi); return s.reindex(X.index),x.nn.reindex(X.index)
def fase(X):
    y=X.temp; return np.select([(X.dep=='uni')&(y==2024),y>=2025,(X.dep=='mlb')&(y<=2017)|X.dep.isin(['nfl','cfb'])&(y<=2014)],['ENTRENO','CIEGO','ENTRENO'],'ELEGIR')
def liq(d,mas,l='cl',p=0,k=1.):
    """mas: serie de bool; p = puntos en contra; k = factor de la cuota"""
    b=np.where(d.dep.isin(['mlb','uni']),1.87,1.909); qo,qu=(('qo','qu') if l=='cl' else ('aqo','aqu')); q=np.where(mas,d[qo].fillna(pd.Series(b,d.index)),d[qu].fillna(pd.Series(b,d.index)))*k; s=np.where(mas,1,-1); z=(d.pts-(d[l]+s*p))*s; return pd.Series(np.where(d[l].isna()|d.pts.isna(),np.nan,np.where(z>0,q-1,np.where(z<0,-1.,0.))),d.index)
def zd(u,dia):
    u=u.dropna(); 
    if len(u)<10: return np.nan
    g=u.groupby(dia[u.index]).agg(['sum','count']); r=u.mean(); return r/(np.sqrt(((g['sum']-r*g['count'])**2).sum())/len(u))
def tx(u,dia):
    u=u.dropna(); n=len(u); return f'n {n:4d} ac {(u>0).sum()/max((u!=0).sum(),1)*100:4.1f}% ROI {u.mean()*100:+5.1f}% z {zd(u,dia):+.2f}' if n>9 else f'n {n}'
def senal(X,dep,v,c,col=None):
    s=X[col or {'viento':'SW','temp':'ST'}[v]]; al=dep in('nfl','cfb') and v=='viento'; k=(X.dep==dep)&(s.abs()>=c); return k,(s<0 if al else s>0)
if __name__=='__main__':
    X=carga(); X['fase']=fase(X); X.to_pickle(sys.argv[1]+'.x.pkl'); X=X[X.cl.notna()&X.pts.notna()]
    print('cobertura (con sorpresa de viento)',X.groupby('dep').SW.apply(lambda s:round(s.notna().mean(),2)).to_dict(),'| km mediana',X.groupby('dep').km.median().to_dict(),'| minutos antes',X.omin.median())
    V=X[X.fase!='CIEGO']
    for d,g in V.groupby('dep'):
        h=g[g.SW.notna()]; print(f'\n######## {d} {len(h)} · corr previsto-observado viento {h.fW.corr(h.oW):.2f}, temp {h.fT.corr(h.oT):.2f}; con el dato oficial del partido: observado {h.oW.corr(h.ofi):.2f}, previsto {h.fW.corr(h.ofi):.2f} · desv. sorpresa {h.SW.std():.1f} mph, {h.ST.std():.1f} °F')
        for c,n in(('SW','viento'),('ST','temp'),('PW','viento 24 h antes'),('PT','temp 24 h antes'),('fW','viento previsto')):
            r=(h.pts-h.cl).clip(-40,40); k=h[c].notna()&r.notna(); m=k&h.ap.notna()&((h.cl-h.ap).abs()<9); b=np.polyfit(h[c][k],r[k],1)[0]; t=lambda A,B:np.corrcoef(A,B)[0,1]*len(A)**.5; print(f'   {n:18s} tanteo − última línea por 10 unidades {b*10:+.2f} (z {t(h[c][k],r[k]):+.2f}) | la línea se movió por 10 unidades {np.polyfit(h[c][m],(h.cl-h.ap)[m],1)[0]*10:+.2f} (z {t(h[c][m],(h.cl-h.ap)[m]):+.2f}, n {m.sum()})')
        for v,c0 in(('viento','SW'),('temp','ST')):
            c=g[g.fase=='ENTRENO'][c0].abs().quantile(.9); K=X[X.dep==d]; k,mas=senal(K,d,v,c); print(f' == {d}:{v} corte {c:.1f}')
            for f in ['ENTRENO','ELEGIR']+(['CIEGO'] if f'{d}:{v}' in PASAN else []):
                z=K[k&(K.fase==f)]
                if not len(z): continue
                m=mas[z.index]; u=liq(z,m); print(f'   {f:8s} {tx(u,z.dia)} | Más {tx(u[m],z.dia)} | Menos {tx(u[~m],z.dia)}')
            kp,mp=senal(K,d,v,c,{'SW':'PW','ST':'PT'}[c0]); z=K[kp&(K.fase!='CIEGO')]; print('   placebo 24 h antes',tx(liq(z,mp[z.index]),z.dia)); z=K[K[c0].notna()&(K.fase!='CIEGO')]; print('   todos: Más',tx(liq(z,pd.Series(True,z.index)),z.dia),'| Menos',tx(liq(z,pd.Series(False,z.index)),z.dia))
