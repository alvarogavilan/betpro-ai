"""C1: une football-data (Bet365 y Betfair, cuota temprana y de cierre) con los mercados 1X2 y 2,5 de Polymarket y guarda precio de Polymarket en el corte, 24 h antes y al abrir."""
import sys,glob,os,csv,datetime as dt,numpy as np,polars as pl; sys.path[:0]=['/home/user/ag_datos/ola4/polymarket','/home/user/betpro-ai/scripts/comite/poly_patrones']
from comun4 import T; from nombres import nor,sim; from zoneinfo import ZoneInfo
UK=ZoneInfo('Europe/London'); FD='/home/user/ag_datos/futbol-tiempo/fd'
M=pl.read_parquet(T+'/M.parquet').filter(pl.col('dep').str.starts_with('futbol')&(pl.col('gi')>1753900000))
H=pl.concat([pl.read_parquet(f) for f in sorted(glob.glob(T+'/hora/*.parquet'))]).join(M.select('mid'),on='mid',how='semi').sort('mid','h')
ser={m[0]:(g['h'].to_numpy(),g['p'].to_numpy()) for m,g in H.group_by(['mid'])}; P={}
for r in M.filter(pl.col('mt')=='moneyline').select('kid','mid','g','gi','L0','r0').rows(named=True):
    if r['L0'] in('empate_si','eq1_si','eq2_si'): P.setdefault(r['kid'],dict(gi=r['gi'],ou=None,kid=r['kid']))[r['L0']]=(r['mid'],r['r0'],r['g'])
for k,m,r0 in M.filter((pl.col('mt')=='totals')&(pl.col('l')==2.5)).select('kid','mid','r0').rows():
    if k in P: P[k]['ou']=(m,r0)
P=[d for d in P.values() if all(k in d for k in('empate_si','eq1_si','eq2_si'))]; por={}
for d in P: d['n1'],d['n2']=nor(d['eq1_si'][2] or ''),nor(d['eq2_si'][2] or ''); por.setdefault(d['gi']//86400,[]).append(d)
fl=lambda x: float(x) if x not in(None,'') else None
def precio(mid,corte,gi,maxh):
    x=ser.get(mid)
    if x is None: return None
    hh=(corte-gi)//3600; i=np.searchsorted(x[0],hh)-1
    return None if i<0 or hh-x[0][i]>maxh else float(x[1][i])
def primera(mid,corte,gi):
    x=ser.get(mid)
    if x is None: return None
    hh=(corte-gi)//3600; return float(x[1][0]) if x[0][0]<=hh-24 else None
out=[];nf=0;malos=0
for f in sorted(glob.glob(FD+'/*_2526.csv')+glob.glob(FD+'/*_2627.csv')):
    for r in csv.DictReader(open(f,encoding='utf-8-sig',errors='replace')):
        if not r.get('Date') or not r.get('FTR'): continue
        nf+=1; ts=int(dt.datetime.strptime(r['Date']+' '+(r.get('Time') or '15:00'),'%d/%m/%Y %H:%M').replace(tzinfo=UK).timestamp()); h,a=nor(r['HomeTeam']),nor(r['AwayTeam']); best=None
        for k in(-1,0,1):
            for d in por.get(ts//86400+k,[]):
                if abs(d['gi']-ts)>5400: continue
                s1,s2=sim(h,d['n1']),sim(a,d['n2'])
                if min(s1,s2)>=.4 and s1+s2>(best[0] if best else 1.25): best=(s1+s2,d)
        if not best: continue
        d=best[1]
        if d[{'H':'eq1_si','D':'empate_si','A':'eq2_si'}[r['FTR']]][1]!=1.0: malos+=1; continue
        u=dt.datetime.fromtimestamp(ts,dt.timezone.utc); wd=u.weekday(); back=(wd-4)%7 if wd in(4,5,6,0) else (wd-1)%7
        ct=int((u-dt.timedelta(days=back)).replace(hour=12,minute=0,second=0,microsecond=0).timestamp()); gi=d['gi']
        gol=int(r['FTHG'])+int(r['FTAG'])
        for sel,(mid,inv,g,c0) in {'H':(d['eq1_si'][0],0,r['FTR']=='H','H'),'D':(d['empate_si'][0],0,r['FTR']=='D','D'),'A':(d['eq2_si'][0],0,r['FTR']=='A','A'),'O':(d['ou'][0] if d['ou'] else None,0,gol>2,'>2.5'),'U':(d['ou'][0] if d['ou'] else None,1,gol<3,'<2.5')}.items():
            z=lambda p: None if p is None else (1-p if inv else p); R=dict(kid=d['kid'],div=r['Div'],ts=ts,gi=gi,ct=ct if ct<gi-3600 else None,sel=sel,mid=mid,inv=inv,gana=int(g))
            for b in('B365','BFE','Avg','Max'): R[b]=fl(r.get(b+c0)); R[b+'C']=fl(r.get(b+'C'+c0))
            if mid is not None:
                if R['ct']: R['p']=z(precio(mid,ct,gi,12)); R['p24']=z(precio(mid,ct-86400,gi,24)); R['pa']=z(primera(mid,ct,gi))
                R['q']=z(precio(mid,gi-3600,gi,4)); R['q24']=z(precio(mid,gi-3600-86400,gi,24)); R['q6']=z(precio(mid,gi-3600-21600,gi,12)); R['qa']=z(primera(mid,gi-3600,gi))
            out.append(R)
D=pl.DataFrame(out,infer_schema_length=None); D.write_parquet(T+'/futbol.parquet'); print('partidos football-data',nf,'unidos',D['kid'].n_unique(),'descartados por resultado',malos); print(D.select(pl.all().null_count()))
print(D.group_by('sel').agg(pl.len(),pl.col('p').count(),pl.col('p24').count(),pl.col('q').count(),pl.col('B365').count(),pl.col('B365C').count(),pl.col('BFE').count()))
