# Tabla de trabajo de NBA y WNBA. NO calcula ganancias.
import gzip,json,glob,sys,numpy as np,pandas as pd
sys.path.insert(0,'/home/user/betpro-ai/scripts/comite/sobrerreaccion'); import datos as SB
D=pd.read_pickle('/home/user/ag_datos/ola6/nba_arbitros/D.pkl').drop(columns=['refs','jefe']).copy()
num=SB.num; dec=lambda a: np.nan if a!=a or a==0 or abs(a)<100 else (1+100/abs(a) if a<0 else 1+a/100)
FUERA=('live','accuscore','numberfire','teamrankings','consensus')
def am(x):
    try: return float(str((x or {}).get('american')).replace('EVEN','100').replace('+',''))
    except Exception: return np.nan
R=[]
for f in sorted(glob.glob('/home/user/ag_datos/mapa/us/nbaest__espn_nba_*.jsonl.gz')):
    for l in gzip.open(f,'rt'):
        r=json.loads(l); e=r['eq']
        if 'home' not in e or 'away' not in e: continue
        d=dict(id=r['id'])
        for s,c in (('home','h'),('away','a')):
            L=[num(x) for x in (e[s].get('lin') or [])]
            for i in range(4): d[f'{c}q{i+1}']=L[i] if len(L)>=4 else np.nan
        for it in (r.get('core') or [])+(r.get('pc') or []):
            n=str((it.get('provider') or {}).get('name')).lower()
            if any(x in n for x in FUERA): continue
            if num(it.get('overUnder'))!=num(it.get('overUnder')): continue
            for s,c in (('homeTeamOdds','h'),('awayTeamOdds','a')):
                o=it.get(s) or {}; v=am((o.get('close') or {}).get('moneyLine')); d['ml'+c]=dec(v if v==v else num(o.get('moneyLine')))
            break
        R.append(d)
R=pd.DataFrame(R).drop_duplicates('id'); D=D.merge(R,on='id',how='left')
Q=[]
for f in sorted(glob.glob('/home/user/datos/sbr_html/nba-odds-*.html')):
    y,_=SB._temp_de(f); x=SB._tabla_html(f); x['fe']=SB.fechas(x.Date,y,_)
    for a,b in SB.pares(x):
        pv,pl=num(a.Final),num(b.Final)
        if pv!=pv or pl!=pl or pd.isna(a.fe): continue
        Q.append(dict(k=f'{a.fe:%Y%m%d}_{int(pl)}_{int(pv)}',sa=dec(num(a.ML)),sh=dec(num(b.ML))))
Q=pd.DataFrame(Q).drop_duplicates('k',keep=False); D=D.merge(Q,on='k',how='left')
v=D.temp<=2017
for c,s in (('mlh','sh'),('mla','sa')): D.loc[v,c]=D.loc[v,s]
m=1/D.mlh+1/D.mla; bad=~m.between(1.0,1.12); D.loc[bad,['mlh','mla']]=np.nan
D['mar']=D.ph-D.pa
# cajas: por equipo y partido
B=[]
for y in range(2008,2028):
    p=pd.read_parquet(f'/home/user/ag_datos/ola2_inventor_deportes/sdv/nba_{y}.parquet',columns=['game_id','season','season_type','athlete_id','team_id','minutes','field_goals_made','field_goals_attempted','three_point_field_goals_made','three_point_field_goals_attempted','free_throws_made','free_throws_attempted','offensive_rebounds','defensive_rebounds','turnovers','points','starter'])
    for c in p.columns[5:-1]: p[c]=pd.to_numeric(p[c],errors='coerce')
    B.append(p)
B=pd.concat(B,ignore_index=True); B.columns=['id','ses','tp','j','te','mi','fgm','fga','tm','ta','fm','fa','orb','drb','to_','pts','st']
B['id']=B.id.astype(str); B['te']=B.te.astype(str); B=B.drop_duplicates(['id','te','j']); B.to_pickle('jug.pkl')
D=D.sort_values(['fecha','t']).reset_index(drop=True); D.to_pickle('N.pkl')
print(D.groupby('temp').agg(n=('id','size'),q=('hq1','count'),ml=('mlh','count'),to2=('to2','count')).T.to_string())
d=D[D.mlh.notna()&D.sp.notna()]; p=(1/d.mlh)/(1/d.mlh+1/d.mla)
from scipy.stats import norm
z=p-norm.cdf(-d.sp/12.5); print('ML implícita − la del hándicap, por temporada',z.groupby(d.temp).agg(['mean','std',lambda x:(x.abs()>.08).mean()]).round(3).T.to_string())
print('cajas',B.groupby('ses').id.nunique().to_dict()); print('casan',D.id.isin(B.id).groupby(D.temp).mean().round(3).to_dict())
q=D[['hq1','hq2','hq3','hq4']].sum(axis=1)-D.ph; print('cuartos+OT coherentes',(q<=0).mean(), 'sin OT exactos',(q[D.nper==4]==0).mean(), 'nper',D.nper.value_counts().to_dict())
