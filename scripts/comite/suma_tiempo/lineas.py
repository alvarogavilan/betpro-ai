import pandas as pd,numpy as np,sys
b=pd.read_pickle('/home/user/ag_datos/mapa/base.pkl'); n=pd.read_pickle('/home/user/ag_datos/ncaab_lineas.pkl')
L={k:b[b.liga==k] for k in b.liga.unique() if any(w in k.lower() for w in('nfl','ncaaf','college-football','nba','ncaa','basketball'))}; print({k:len(v) for k,v in L.items()})
def prep(d):
    d=d[d.to.notna()&d.sp.notna()&d.ph.notna()&(d.to>20)].copy(); d['dia']=pd.to_datetime(d.d.astype(str)).dt.strftime('%Y-%m-%d'); d['x']=d.ph+d.pa-d.to; d['D']=(d.to-d.sp.abs())/2; d['F']=(d.to+d.sp.abs())/2; return d.sort_values('dia')
N=n.rename(columns={}).copy(); L['ncaab_largo']=N
def r(d,lado):
    q=(d.qo if lado=='mas' else d.qu); q=q.where(q.between(1.6,2.3),1.909); w=d.x>0 if lado=='mas' else d.x<0; x=pd.Series(np.where(w,q-1,np.where(d.x==0,0,-1.)),index=d.index); m=x.mean(); s=(x-m).groupby(d.dia).sum(); return m,m*len(d)/np.sqrt((s**2).sum()),len(d)
for k,d in L.items():
    d=prep(d)
    if len(d)<1000: continue
    u=d.dia.unique(); a,c=d.dia.iloc[len(d)//2],d.dia.iloc[3*len(d)//4]; f=np.where(d.dia<a,0,np.where(d.dia<c,1,2))
    for nom,col,lado in(('B1','D','mas'),('B2','F','menos')):
        t=d[f==0][col].quantile(.05 if nom=='B1' else .95); m=(d[col]<=t) if nom=='B1' else (d[col]>=t); o=[r(d[m&(f==i)],lado) for i in(0,1)]; ps=all(z>1 and e>0 for e,z,_ in o)
        print(f'{k:22s} {nom} corte {t:6.1f} n {len(d)} {a} {c} |',' | '.join(f'{100*e:+.1f}% z {z:.2f} n {w}' for e,z,w in o),'PASA' if ps else '')
        if ps and 'ciego' in sys.argv: print('    CIEGO %+.1f%% z %.2f n %d'%((lambda e,z,w:(100*e,z,w))(*r(d[m&(f==2)],lado))))
