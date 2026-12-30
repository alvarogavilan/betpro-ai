"""Rehace la tabla de líneas del universitario. Uso: tabla.py <dir espn ncaab> <dir xlsx sbr> <base.pkl del mapa> <salida.pkl>"""
import sys,os,glob,gzip,json,numpy as np,pandas as pd
from concurrent.futures import ProcessPoolExecutor
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','sobrerreaccion')); import datos as SB
ESP,XL,MB,OUT=sys.argv[1:5]
def num(x):
    try: return float(x)
    except Exception: return np.nan
def ta(s):
    try: return float(str(s).split('-')[1])
    except Exception: return np.nan
def lee(f):
    R=[]
    for l in gzip.open(f,'rt'):
        r=json.loads(l); b=r.get('box') or {}; e=r['eq']; h,a=b.get('home') or {},b.get('away') or {}; k='freeThrowsMade-freeThrowsAttempted'
        R.append(dict(id=str(r['id']),t=r['fecha'],h=str(e['home'].get('id')),a=str(e['away'].get('id')),hn=e['home'].get('nom') or e['home'].get('n'),ph=num(e['home'].get('pts')),pa=num(e['away'].get('pts')),neu=bool(r.get('neutral')),
          ofic_s='|'.join(o['n'] for o in r.get('ofic') or [] if o.get('n')),fta=ta(h.get(k))+ta(a.get(k)),fouls=num(h.get('fouls'))+num(a.get('fouls'))))
    return R
if __name__=='__main__':
    F=sorted(glob.glob(ESP+'/nbaest__espn_ncaab_*.jsonl.gz')); r=json.loads(next(gzip.open(F[5],'rt'))); print({k:str(v)[:160] for k,v in r.items() if k in('fecha','eq','temp','neutral','ofic')})
    with ProcessPoolExecutor(8) as e: D=pd.DataFrame([x for R in e.map(lee,F) for x in R]).drop_duplicates('id')
    D['t']=pd.to_datetime(D.t,utc=True); D['fecha']=(D.t-pd.Timedelta(hours=9)).dt.tz_localize(None).dt.normalize(); D['temp']=D.fecha.dt.year-(D.fecha.dt.month<8)
    S=SB.sbr_ncaab(XL); print('SBR',S.shape,list(S.columns)[:20])
    S=S.assign(d=pd.to_datetime(S.fecha).dt.normalize()); K=[]
    for s in(0,1,-1):
        for A,B,sg in(('pl','pv',1),('pv','pl',-1)): K.append(S.assign(d=S.d+pd.Timedelta(days=s),ph=S[A],pa=S[B],sp=S.sp_c*sg,o=abs(s)*2+(sg<0))[['d','ph','pa','to_c','sp','o']])
    K=pd.concat(K).dropna(subset=['to_c']); D['d']=D.fecha; g=D.groupby(['d','ph','pa']).id.transform('size'); n=K.groupby(['d','ph','pa','o']).to_c.transform('size'); K=K[n==1].sort_values('o').drop_duplicates(['d','ph','pa'])
    D=D.merge(K.rename(columns={'to_c':'to_s','sp':'sp_s'}).drop(columns='o'),on=['d','ph','pa'],how='left'); D.loc[g.values>1,['to_s','sp_s']]=np.nan
    M=pd.read_pickle(MB); M=M[M.liga=='ncaab'][['id','to','sp','qo','qu','toap']].assign(id=lambda x:x.id.astype(str)).drop_duplicates('id'); D=D.merge(M,on='id',how='left')
    both=D[D.to.notna()&D.to_s.notna()]; print('coinciden SBR y ESPN: n',len(both),'dif media',round((both.to-both.to_s).abs().mean(),2),'| > 5 puntos',round(((both.to-both.to_s).abs()>5).mean(),3))
    D['src']=np.where(D.to_s.notna(),'sbr',np.where(D.to.notna(),'espn','')); D['to']=D.to_s.fillna(D.to); D['sp']=D.sp_s.fillna(D.sp); D.loc[D.to_s.notna(),['qo','qu']]=np.nan
    print(D.groupby('temp').agg(n=('id','size'),linea=('to','count'),fta=('fta','count'),arb=('ofic_s',lambda s:(s.str.count(r'\|')>=1).sum())).to_string()); D.to_pickle(OUT)
