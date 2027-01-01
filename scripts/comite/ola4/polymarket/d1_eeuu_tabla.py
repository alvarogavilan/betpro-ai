"""D1: partidos de ESPN con cuota de cierre (DraftKings; ESPN BET antes de diciembre de 2025) unidos a Polymarket. Solo desde 1/10/2025."""
import json,gzip,subprocess,re,sys,unicodedata,datetime as dt,polars as pl; sys.path.insert(0,'/home/user/ag_datos/ola4/polymarket'); from comun4 import T,INI
B='https://github.com/alvarogavilan/betpro-ai/releases/download/'
SRC={'nba':['biblioteca-datos/nbaest__espn_nba_2025.jsonl.gz','biblioteca-datos/nbaest__espn_nba_2026.jsonl.gz'],'ncaab':['biblioteca-datos/nbaest__espn_ncaab_2025.jsonl.gz','biblioteca-datos/nbaest__espn_ncaab_2026.jsonl.gz'],
 'ncaaf':['biblioteca-datos/ncaaf__espn_2025.jsonl.gz','biblioteca-datos/ncaaf__espn_2026.jsonl.gz'],'nfl':['eeuu-props/espn_nfl_20230901.jsonl.gz','eeuu-props/espn_nfl_20251201_lin.jsonl.gz'],'nhl':['eeuu-props/espn_nhl_20240301.jsonl.gz'],'mlb':['eeuu-props/espn_mlb_20260320.jsonl.gz']}
def am(x):
    try: x=float(str(x).replace('+','').replace('EVEN','100')); return None if x==0 or abs(x)<100 else (1+x/100 if x>0 else 1-100/x)
    except Exception: return None
def nu(x):
    try: return float(str(x).lstrip('ou+'))
    except Exception: return None
def g(d,*k):
    for z in k: d=(d or {}).get(z) if isinstance(d,dict) else None
    return d
def nor(s): return re.sub(r'[^a-z0-9 ]','',unicodedata.normalize('NFKD',(s or '').lower().replace('-',' ').replace('&','')).encode('ascii','ignore').decode()).strip()
ts=lambda s:int(dt.datetime.fromisoformat(s.replace('Z','+00:00')).timestamp())
def cuotas(o):
    R={}
    for m in('open','close'):
        if o.get('moneyline'):   # formato pickcenter
            p=o; 
            for l in('home','away'): R[f'ml_{l}_{m}']=am(g(p,'moneyline',l,m,'odds')); R[f'sl_{l}_{m}']=nu(g(p,'pointSpread',l,m,'line')); R[f'so_{l}_{m}']=am(g(p,'pointSpread',l,m,'odds'))
            R['to_'+m]=nu(g(p,'total','over',m,'line')); R['oo_'+m]=am(g(p,'total','over',m,'odds')); R['ou_'+m]=am(g(p,'total','under',m,'odds'))
        else:
            for l in('home','away'): h=o.get(l+'TeamOdds') or {}; R[f'ml_{l}_{m}']=am(g(h,m,'moneyLine','american')); R[f'sl_{l}_{m}']=nu(g(h,m,'pointSpread','american')); R[f'so_{l}_{m}']=am(g(h,m,'spread','american'))
            R['to_'+m]=nu(g(o,m,'total','american')); R['oo_'+m]=am(g(o,m,'over','american')); R['ou_'+m]=am(g(o,m,'under','american'))
    return R
M=pl.read_parquet(T+'/M.parquet').filter(pl.col('gi')>=INI); out=[]
for dep,fs in SRC.items():
    G=[];por={}
    for k,kid,t,gi,s0,s1,mid,r0 in M.filter((pl.col('dep')==dep)&(pl.col('mt')=='moneyline')&(pl.col('L0')=='eqA')).select('k','kid','t','gi','s0','s1','mid','r0').rows(): por.setdefault(gi//86400,[]).append((gi,nor(s0),nor(s1),kid,mid,r0,k))
    n=0;vis=set()
    for f in fs:
        p=subprocess.Popen(['curl','-sfL',B+f],stdout=subprocess.PIPE)
        for l in gzip.open(p.stdout,'rt'):
            d=json.loads(l); t=ts(d.get('fecha') or d['t'])
            if t<INI: continue
            if 'eq' in d:
                H,A=d['eq']['home'],d['eq']['away']; nh,na=nor(H['nom']),nor(A['nom']); hs,as_=H.get('pts'),A.get('pts'); ab=(nor(A.get('abr')),nor(H.get('abr')))
                od=[x for x in (d.get('pc') or [])+(d.get('core') or []) if 'raft' in g(x,'provider','name') or 'ESPN' in g(x,'provider','name')]; od=[x for x in od if 'ive' not in g(x,'provider','name')]
            else:
                c={x[0]:x for x in d['cab']}; nh,na=None,None; hs,as_=c['home'][3],c['away'][3]; ab=(c['away'][2].lower(),c['home'][2].lower()); od=[x[2]|{'provider':{'name':x[1]}} for x in d['odds'] if ('raft' in x[1] or 'ESPN' in x[1]) and 'ive' not in x[1]]
            if not od or hs in(None,'') or d.get('e',d.get('id')) in vis: continue
            od.sort(key=lambda x:'raft' not in x['provider']['name']); q=cuotas(od[0])
            if q['to_close'] is None and len(od)>1: q=cuotas(od[1])
            n+=1; best=None
            AL={'la':'lar','jac':'jax','was':'wsh','sj':'sjs','tb':'tbl','nj':'njd','la ':'lak','oak':'ath','chw':'cws','az':'ari','nsh':'nsh','utah':'uta','mon':'mtl','vgk':'veg','vgs':'vgk','clb':'cbj','cal':'cgy','lak':'la'}
            eq=lambda a,b: a==b or AL.get(a)==b or AL.get(b)==a
            for k in(-1,0,1):
                for c in por.get(t//86400+k,[]):
                    if abs(c[0]-t)>4*3600: continue
                    if nh is not None:
                        m=lambda a,b: 2 if a==b else (1 if (b.endswith(' '+a) or b.startswith(a+' ') or a.startswith(b+' ')) else 0)
                        s=(m(c[1],na),m(c[2],nh)); w=(m(c[1],nh),m(c[2],na))
                        if min(s)>0 and sum(s)>(best[0] if best else 1): best=(sum(s),c,0)
                        elif min(w)>0 and sum(w)>(best[0] if best else 1): best=(sum(w),c,1)
                    else:
                        z=c[6].split('-')
                        if len(z)<3: continue
                        if eq(z[1],ab[0]) and eq(z[2],ab[1]): best=(9,c,0)
                        elif eq(z[1],ab[1]) and eq(z[2],ab[0]): best=(9,c,1)
            if not best: continue
            c=best[1]; hs,as_=float(hs),float(as_)
            if hs==as_ or c[3] in vis: continue
            gana0=(hs>as_) if best[2] else (as_>hs)
            if c[5]!=float(gana0): malo=1
            else: malo=0
            vis.add(c[3]); vis.add(d.get('e',d.get('id'))); out.append(dict(dep=dep,kid=c[3],mid=c[4],gi=c[0],t=t,s0home=best[2],hs=hs,as_=as_,malo=malo)|q)
    print(dep,'ESPN con cuota',n,'· Polymarket',sum(map(len,por.values())),'· unidos',sum(1 for o in out if o['dep']==dep),'· resultado distinto',sum(o['malo'] for o in out if o['dep']==dep),flush=True)
D=pl.DataFrame(out,infer_schema_length=None); D.write_parquet(T+'/eeuu.parquet'); print(D.group_by('dep').agg(pl.len(),*[pl.col(c).count() for c in('ml_home_close','sl_home_close','so_home_close','to_close','oo_close','to_open')]))
