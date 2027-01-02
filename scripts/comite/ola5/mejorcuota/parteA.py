import pandas as pd,numpy as np
from scipy.stats import norm
D=pd.read_pickle('C.pkl'); D=D[D.to.notna()].copy(); D['r']=D.h+D.a
SG=dict(mlb=4.45,nhl=2.35,nfl=13.3,ncaaf=16.5,uni=6.4,prim=4.9); D['s']=D.dep.map(SG)
G=D.groupby(['dep','id','g']).mu.median().groupby(['dep','id']).agg(['median','count']); D=D.join(G.rename(columns={'median':'M','count':'ng'}),on=['dep','id']); mt=D.groupby(['dep','id','g']).to.median().groupby(['dep','id']).median(); D=D.join(mt.rename('MT'),on=['dep','id'])
ent=(D.to%1==0); hi=np.where(ent,D.to+.5,D.to); lo=np.where(ent,D.to-.5,D.to); pO=1-norm.cdf((hi-D.M)/D.s); pU=norm.cdf((lo-D.M)/D.s)
D['evO']=pO*(D.qo-1)-pU; D['evU']=pU*(D.qu-1)-pO; z=D.r-D.to; D['uO']=np.where(z>0,D.qo-1,np.where(z<0,-1.,0)); D['uU']=np.where(z<0,D.qu-1,np.where(z>0,-1.,0))
# --- señales
P=pd.read_pickle('/home/user/ag_datos/verano/mlb_ap.pkl.todos'); P=P[(P.tipo=='R')&P.ab&(P.sched_ent!=7)].copy(); P['mes']=P.fecha.str[5:7]
for c,o in(('w_temp','dt'),('of_out','dw')):
    P[c]=pd.to_numeric(P[c],errors='coerce'); n=P.groupby(['venue','mes'])[c].transform('mean'); P[o]=P[c]-n
P['espn_id']=P.espn_id.astype(str).str.split('.').str[0]
M={}
M['MLB calor (Más)']=('mlb',set(P[P.dt>=14].espn_id),'O'); M['MLB vuelo (Más)']=('mlb',set(P[(3*P.dw+.33*P.dt>=29.7)&(P.dt<14)].espn_id),'O')
Q=pd.read_pickle('/home/user/ag_datos/ola4/auditor/D.pkl'); M['Primavera (Menos)']=('prim',set(Q[Q.P<=-1].id.astype(str)),'U')
U=pd.read_pickle('/home/user/ag_datos/ola4/auditor/uni.pkl'); U['id']=U.id.astype(str); a=U.s_x<=-7.8; b=(U.dv<=-10)&~a; c=((U.dv/10+U.s_x/7.8)<=-1)&~a&~b
M['Univ. raro (Menos)']=('uni',set(U[a].id),'U'); M['Univ. contra (Menos)']=('uni',set(U[b].id),'U'); M['Univ. suma (Menos)']=('uni',set(U[c].id),'U')
M['Univ. los tres juntos']=('uni',set(U[a|b|c].id),'U')
C=pd.read_pickle('C.pkl'); x=C[C.dep=='ncaaf'].groupby('id').agg(t=('to','median'),s=('sp','median')); M['NCAAF gran favorito (Más)']=('ncaaf',set(x[(x.t-x.s.abs())/2<=7].index),'O')
g=pd.read_csv('/home/user/datos/nvp/games.csv',low_memory=False); M['NFL viento ≥10 (Menos)']=('nfl',set(g[g.roof.isin(['outdoors','open'])&(pd.to_numeric(g.wind,errors='coerce')>=10)].game_id),'U')
for d,n in(('mlb','MLB todos'),('uni','Univ. todos'),('ncaaf','NCAAF todos'),('nfl','NFL todos'),('prim','Primavera todos'),('nhl','NHL todos')):
    for l in 'OU': M[f'{n} {"Más" if l=="O" else "Menos"}']=(d,None,l)
def nom(c):
    k=c.lower()
    return 'Bet365' if 'bet365' in k else 'Betfair' if 'betfair' in k else 'Caesars/WH' if 'caesar' in k or 'william' in k else 'Kambi' if 'unibet' in k or 'sugar' in k else 'DraftKings' if 'draft' in k else 'MGM' if c=='MGM' else c
D['n']=D.casa.map(nom)
def r(x,dia):
    x=x.dropna(); n=len(x)
    if n<5: return f'n{n}'
    m=x.mean(); s=(x-m).groupby(dia.reindex(x.index)).sum(); return f'{100*m:+.1f}% (n {n}, z {m*n/np.sqrt((s**2).sum()):.1f})'
print('REAL / ESPERADA con mediana de casas. Extra en € por apuesta de 50 €')
for k,(d,ids,l) in M.items():
    X=D[(D.dep==d)&(D.ng>=3)]; X=X if ids is None else X[X.id.isin(ids)]
    if X.id.nunique()<8: print('\n##',k,'n',X.id.nunique(),'insuficiente'); continue
    u,e,ln='u'+l,'ev'+l,l; dia=X.drop_duplicates('id').set_index('id').dia
    print('\n##',k,'| partidos con ≥3 casas',X.id.nunique(), X.dia.min()[:4],X.dia.max()[:4])
    H=X.sort_values(e,ascending=False).drop_duplicates(['id','n']); pu=H.pivot(index='id',columns='n',values=u); pe=H.pivot(index='id',columns='n',values=e)
    if ids is not None:
        for c in pu.columns:
            if pu[c].notna().sum()>=max(20,.15*len(pu)): print(f'   {c:20s}',r(pu[c],dia),f'esperada {100*pe[c].mean():+.1f}%')
    prin='Bet365' if 'Bet365' in pu and pu.Bet365.notna().sum()>=20 else 'Betfair' if 'Betfair' in pu else pu.notna().sum().idxmax()
    base=pu[pu[prin].notna()].index
    def mejor(S,ix):
        S=[s for s in S if s in pu]; q=pe.loc[ix,S]; q=q[q.notna().all(axis=1)] if len(S)<4 else q; j=q.values; m=np.nanargmax(np.where(np.isnan(j),-9,j),1); return pd.Series(pu.loc[q.index,S].values[np.arange(len(q)),m],q.index),pd.Series(np.nanmax(j,1),q.index)
    for nn,S in((f'2: {prin}+Betfair',[prin,'Betfair']),(f'3: +Caesars/WH',[prin,'Betfair','Caesars/WH']),('2: +Caesars/WH',[prin,'Caesars/WH']),('todas',list(pu.columns))):
        S=list(dict.fromkeys(S)); 
        if len([s for s in S if s in pu])<2 or nn.startswith('2: +') and 'Betfair' in pu and pu.Betfair.reindex(base).notna().sum()>=20: continue
        a,b=mejor(S,base)
        if len(a)<10: continue
        da=(a-pu.loc[a.index,prin]); db=b-pe.loc[a.index,prin]; print(f'   {nn:24s} real {r(a,dia)} vs {prin} {100*pu.loc[a.index,prin].mean():+.1f}% | extra real {50*da.mean():+.2f} € (±{50*da.std()/len(da)**.5:.2f}) · extra esperado {50*db.mean():+.2f} €')
    # prudente: misma línea que la mediana, solo cuota
    Y=X[(X.to==X.MT)].sort_values('q'+l.lower(),ascending=False); w=Y.drop_duplicates('id').set_index('id')['q'+l.lower()]; b0=Y[Y.n==prin].drop_duplicates('id').set_index('id')['q'+l.lower()]; k2=w.index.intersection(b0.index); print(f'   prudente (misma línea): cuota {b0[k2].mean():.3f} → {w[k2].mean():.3f}, +{50*.52*(w[k2]-b0[k2]).mean():.2f} € por apuesta')
