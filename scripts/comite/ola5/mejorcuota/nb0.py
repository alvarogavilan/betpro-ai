import sys,io,contextlib,re,gzip,json,numpy as np,pandas as pd,warnings; warnings.filterwarnings('ignore')
from base_dec import dec
MALAS=re.compile('live|consensus|teamrankings|numberfire|accuscore|betradar|betegy',re.I)
L=pd.read_pickle('/home/user/ag_datos/ncaab_lineas.pkl'); L['id']=L.id.astype(str); L=L.drop_duplicates('id').set_index('id'); R=[]
n=lambda x:float(x) if x is not None else np.nan
for l in gzip.open('ncaab/ncaab_casas.jsonl.gz','rt'):
    o=json.loads(l)
    for x in o['od']:
        if not MALAS.search(x['c'] or 'live'): R.append((o['id'],x['c'],n(x['to']),dec(x['qo']),dec(x['qu']),n(x['sp']),dec(x['sh']),dec(x['sa']),dec(x['mh']),dec(x['ma'])))
D=pd.DataFrame(R,columns='id casa to qo qu sp sh sa mh ma'.split()).drop_duplicates(['id','casa'])
def g(c):
    c=c.lower()
    for k,v in(('caesar','Caesars'),('unibet','Kambi'),('sugar','Kambi'),('betfair','Betfair')):
        if k in c: return v
    return c
D['g']=D.casa.map(lambda c:g(c) if g(c)!=c.lower() else c); D['h']=D.id.map(L.ph); D['a']=D.id.map(L.pa); D['dia']=D.id.map(L.fecha).dt.strftime('%Y-%m-%d'); D['y']=D.id.map(L.temp); D['neu']=D.id.map(L.neu); D['cto']=D.id.map(L.to); D['csp']=D.id.map(L.sp)
D=D.dropna(subset=['h','a']); D=D[D.h+D.a>=70]
m=1/D.qo+1/D.qu; D.loc[~(m.between(1,1.15)&D.to.between(90,220)),['to','qo','qu']]=np.nan
m=1/D.sh+1/D.sa; D.loc[~(m.between(1,1.15)&D.sp.between(-60,60)),['sp','sh','sa']]=np.nan
m=1/D.mh+1/D.ma; D.loc[~m.between(1,1.15),['mh','ma']]=np.nan
D['ph']=(1/D.mh)/(1/D.mh+1/D.ma); q=lambda c:(D[c]-D.groupby('id')[c].transform('median')).abs(); D['d1'],D['d2'],D['d3']=q('ph'),q('to'),q('sp')
Q=D.groupby(['casa','y']).agg(n=('d2','count'),ml=('d1',lambda x:(x>.15).mean()),t=('d2',lambda x:(x>8).mean()),s=('d3',lambda x:(x>8).mean())); mala=Q[(Q.n>=30)&((Q.ml>.02)|(Q.t>.02)|(Q.s>.02))]; print('fuera por directo\n',mala.round(3)); 
D=D[~pd.MultiIndex.from_frame(D[['casa','y']]).isin(mala.index)].copy(); D.loc[D.d1>.15,['mh','ma','ph']]=np.nan; D.loc[D.d2>8,['to','qo','qu']]=np.nan; D.loc[D.d3>8,['sp','sh','sa']]=np.nan
k=D.sp.notna()&D.ph.notna()&(D.sp.abs()>3); print('hándicap y ganador coherentes',((D.sp<0)==(D.ph>.5))[k].mean().round(3),'| signo igual que el cierre',(np.sign(D.sp)==np.sign(D.csp))[D.sp.abs()>3].mean().round(3))
from scipy.stats import norm
D['mu']=D.to+17.5*norm.ppf((1/D.qo)/(1/D.qo+1/D.qu))
def cons(c,o):
    G=D[D[c].notna()].groupby(['id','g'])[c].median(); d={i:(x.index.get_level_values(1).values,x.values) for i,x in G.groupby(level=0)}; r=np.full(len(D),np.nan); N=np.zeros(len(D))
    for j,(i,b) in enumerate(zip(D.id.values,D.g.values)):
        if i in d: v=d[i]; z=v[1][v[0]!=b]; N[j]=len(v[1]); r[j]=np.median(z) if len(z)>=3 else np.nan
    D['C'+o]=r; D['n'+o]=N
D=D.reset_index(drop=True); cons('to','to'); cons('sp','sp'); cons('ph','ph'); D.drop(columns=['d1','d2','d3']).to_pickle('N.pkl'); print('partidos',D.id.nunique(),D.groupby('g').to.count().to_dict(),'con ≥4 grupos',D[D.nto>=4].id.nunique()); print('neutral con total ≥4',D[(D.nto>=4)&D.neu].id.nunique())
