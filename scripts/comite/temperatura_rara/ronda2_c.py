"""C. Uso: ronda2_c.py <dir trara> <dir gefs>"""
import sys,json,numpy as np,pandas as pd
T,G=sys.argv[1:3]; Z=[np.load(T+f'/o{i}.npz',allow_pickle=True) for i in(1,2)]; R=np.concatenate([z['R'] for z in Z]); dia=np.concatenate([z['dia'] for z in Z]); H=Z[0]['H']; ks={k:i for i,k in enumerate(Z[0]['k'])}; C=json.load(open(T+'/fa.json'))
D=pd.read_csv(T+'/fa.csv',dtype={'id':str}); D['t']=pd.to_datetime(D.t,utc=True); D['Tf']=[(C.get(i+'|1',[np.nan])[0]-32)/1.8 for i in D.id]
a=pd.read_csv(G+'/sbr_nfl.csv').drop_duplicates('game_id').set_index('game_id'); g=pd.read_csv(G+'/games.csv').set_index('game_id'); a=a.join(g[['total']]).rename(columns={'total':'pts'}); b=pd.read_csv(G+'/sbr_cfb.csv',dtype={'id':str}).drop_duplicates('id').set_index('id'); L=pd.concat([a[['pts','to_o','to_c']].assign(l='NFL'),b[['pts','to_o','to_c']].assign(l='NCAAF')]); D=D.set_index('id').join(L,how='inner')
o=[]
for r in D.itertuples():
    hh=r.t.hour+r.t.minute/60; hh+=24*(hh<9.5); h=int(np.argmin(abs(H-hh))); d=pd.Timestamp(r.dia).dayofyear; q=abs(dia-d); m=np.minimum(q,365-q)<=12; o.append(np.nanmean(R[m,h,ks[f'{round(r.lat,2)}_{round(r.lon,2)}']]) if m.any() else np.nan)
D['nor']=o; D['x']=D.Tf-D.nor; D['x']-=D.groupby(D.t.dt.hour).x.transform('mean'); D['y']=D.t.dt.year-(D.t.dt.month<7); D.loc[(D.to_c-D.to_o).abs()>8,'to_o']=np.nan
def liq(d,l,mas): z=(d.pts-l)*(1 if mas else -1); return pd.Series(np.where(l.isna()|d.pts.isna(),np.nan,np.where(z>0,.909,np.where(z<0,-1.,0))),d.index)
def tx(u): u=u.dropna(); n=len(u); return f'n {n:4d} ac {(u>0).sum()/max((u!=0).sum(),1)*100:4.1f}% ROI {u.mean()*100:+5.1f}% z {u.mean()/(u.std()/n**.5):+.2f}' if n>9 else f'n {n}'
print('partidos',D.l.value_counts().to_dict(),'con dato',D.x.notna().mean().round(3),'desv',round(D.x.std(),1))
for l,X in D[D.x.notna()].groupby('l'):
    r=(X.pts-X.to_c); k=r.notna(); s=np.polyfit(X.x[k],r[k],1)[0]; e=r[k].std()/X.x[k].std()/k.sum()**.5; print(f'\n### {l} · puntos − cierre por °C {s:+.3f} (z {s/e:+.2f}) · la línea se mueve con la rareza: corr {(X.to_c-X.to_o).corr(X.x):+.3f}')
    for mas in(False,True):
        k=(X.x>=7.8) if mas else (X.x<=-7.8); u=liq(X,X.to_o,mas); S=X[k]; print('Más con calor raro ' if mas else 'Menos con frío raro','APERTURA',tx(u[k]),'| todos',tx(u),'| ≤2013',tx(u[k&(X.y<=2013)]),'| después',tx(u[k&(X.y>2013)]),'| cierre',tx(liq(S,S.to_c,mas)),'\n   cortes',{c:tx(u[(X.x>=c) if mas else (X.x<=-c)]) for c in(5,6,10,12)})
