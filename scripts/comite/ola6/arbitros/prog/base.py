# Tabla única con tendencias y predicciones. NO calcula ganancias. Uso: base.py <masc|fem>
import sys,glob,gzip,json,numpy as np,pandas as pd
Q=sys.argv[1]
ESP,PK,PAT={'masc':('/home/user/datos_bh/lib','/home/user/datos_bh/ncaab.pkl','nbaest__espn_ncaab_*'),'fem':('/tmp/claude-0/s/121186258727/scratchpad/fem','/home/user/datos_bh/ncaaw.pkl','nbaest__espn_ncaaw_*')}[Q]
def num(x):
    try: return float(x)
    except Exception: return np.nan
def par(s,i=1):
    try: return float(str(s).split('-')[i])
    except Exception: return np.nan
R=[]
for f in sorted(glob.glob(f'{ESP}/{PAT}.jsonl.gz')):
    for l in gzip.open(f,'rt'):
        r=json.loads(l); b=r.get('box') or {}; s=dict(fta=0.,fou=0.,fga=0.,ore=0.,tov=0.)
        for e in('home','away'):
            x=b.get(e) or {}; t=num(x.get('totalTurnovers')); t=t if t==t else num(x.get('turnovers'))
            s['fta']+=par(x.get('freeThrowsMade-freeThrowsAttempted')); s['fou']+=num(x.get('fouls')); s['fga']+=par(x.get('fieldGoalsMade-fieldGoalsAttempted')); s['ore']+=num(x.get('offensiveRebounds')); s['tov']+=t
        o=sorted([(x.get('ord') or 9,x['n']) for x in r.get('ofic') or [] if x.get('n')]); R.append(dict(id=str(r['id']),refs='|'.join(n for _,n in o),jefe=bool(o) and o[0][0]==1,**s))
R=pd.DataFrame(R).drop_duplicates('id'); D=pd.read_pickle(PK); D['id']=D.id.astype(str); D=D.merge(R,on='id',how='left'); D['fecha']=pd.to_datetime(D.fecha); D=D.sort_values(['fecha','t']).reset_index(drop=True)
D.loc[D.fta<=0,'fta']=np.nan; D.loc[D.fou<=0,'fou']=np.nan; D['pts']=D.ph+D.pa
ps=D.fga+.475*D.fta-D.ore+D.tov; ps=ps.where(ps.between(90,230)); D['fta70']=D.fta/ps*140; D['fou70']=D.fou/ps*140
def mp(c):
    g=D.groupby(['temp','fecha'])[c].agg(['sum','count']).groupby(level=0).cumsum().groupby(level=0).shift(1); return D.join((g['sum']/g['count']).rename('x'),on=['temp','fecha'])['x']
for c,n in(('fta','r_fta'),('fou','r_fou'),('fta70','r_fta7'),('fou70','r_fou7')): D[n]=D[c]-mp(c)
D['r_pts']=(D.pts-D.to).where(D.to.between(90,220)&(D.pts>=70)).clip(-45,45)
refs=[s.split('|') if isinstance(s,str) and s else [] for s in D.refs]; fe=D.fecha.values
def tend(ms,k,lam,suf):
    n=len(D); V=D[ms].values.astype(float); M=len(ms); S={}; o={x:np.full((n,M),np.nan) for x in('rec','car','jrec','orec','jcar','ocar')}; nm=np.full(n,np.nan); i=0; z=np.zeros((4,M))
    while i<n:
        j=i
        while j<n and fe[j]==fe[i]: j+=1
        for g in range(i,j):
            rr=refs[g]
            if len(rr)<2: continue
            X=[S.get(r,z) for r in rr]; c=np.array([x[0]/(x[1]+k) for x in X]); e=np.array([x[2]/(x[3]+k) for x in X])
            o['car'][g]=c.sum(0); o['rec'][g]=e.sum(0); o['jrec'][g]=e[0]; o['orec'][g]=e[1:].sum(0); o['jcar'][g]=c[0]; o['ocar'][g]=c[1:].sum(0); nm[g]=min(x[1][0] for x in X)
        for g in range(i,j):
            x=V[g]; ok=~np.isnan(x)
            if not ok.any(): continue
            x=np.where(ok,x,0.)
            for r in refs[g]:
                if r not in S: S[r]=np.zeros((4,M))
                s=S[r]; s[0]+=x; s[1]+=ok; s[2]=np.where(ok,s[2]*lam+x,s[2]); s[3]=np.where(ok,s[3]*lam+1,s[3])
        i=j
    for q,a in o.items():
        for h,m in enumerate(ms): D[f'{m}_{q}{suf}']=a[:,h]
    return nm
D['nmin']=tend(['r_fta','r_fou','r_fta7','r_fou7','r_pts'],20.,.98,'')
if Q=='masc': tend(['r_fta','r_fou'],50.,.99,'_L'); tend(['r_fta','r_fou'],10.,.97,'_C')
L=pd.concat([D[['fecha','temp','id','h','r_fta','r_fou']].rename(columns={'h':'e'}),D[['fecha','temp','id','a','r_fta','r_fou']].rename(columns={'a':'e'})]).sort_values(['fecha','id'],kind='stable')
for m in('r_fta','r_fou'):
    s=L[m].fillna(0); L['S']=s; L['N']=L[m].notna().astype(float); g=L.groupby(['temp','e']); L['e_'+m]=(g.S.cumsum()-s)/(g.N.cumsum()-L.N+6)
D=D.join(L.groupby('id')[['e_r_fta','e_r_fou']].sum(),on='id'); D['s']=D.sp.abs()
D=D[(D.nmin>=15)&D.to.between(90,220)&(D.pts>=70)&D.r_fta_rec.notna()&D.sp.notna()].reset_index(drop=True)
D.to_pickle(f'/home/user/ag_datos/ola6/arbitros/sal/{Q}.pkl'); print(Q,len(D),D.groupby('temp').size().to_dict()); print('jefe conocido',D.jefe.mean().round(3),'hándicap<18',(D.s<18).mean().round(3),'nulos por posesión',D.r_fta7_rec.isna().mean())
print('comprobación del modo jefe+otros=trío',np.nanmax(abs(D.r_fta_jrec+D.r_fta_orec-D.r_fta_rec)))
