import gzip,json,glob,pandas as pd,numpy as np
G=[];P=[];J=[]
def f(x):
    try: return float(x)
    except: return np.nan
def ck(s):
    try:
        if ':' in s: a,b=s.split(':'); return int(a)*60+float(b)
        return float(s)
    except: return np.nan
for fn in sorted(glob.glob('espn/espn_*.jsonl.gz')):
    for l in gzip.open(fn,'rt'):
        r=json.loads(l); h,a=r['eq'].get('home'),r['eq'].get('away')
        if not h or not a: continue
        i=int(r['id'])
        pk=(r['pick'] or [{}])[0]
        G.append((i,r['t'],r['tipo'],r['ses'],bool(r['neutral']),'|'.join(x or '' for x in r['notas']),h['ab'],a['ab'],int(h['id']),int(a['id']),f(h['p']),f(a['p']),h['lin'],a['lin'],(pk.get('provider') or {}).get('name'),pk.get('overUnder'),pk.get('spread'),len(r['pbp'])))
        for k,p in enumerate(r['pbp']): P.append((i,k,p[0],p[1],ck(p[2] or ''),p[3],p[4],p[5],int(p[6] or 0),int(p[7][0] or 0) if p[7] else 0,int(p[7][1] or 0) if len(p[7])>1 else 0,p[8]))
        K=r['k'] or []
        for x in r['jug']:
            s=dict(zip(K,x['s'] or [])); mk=lambda c,j: f(str(s.get(c,'')).split('-')[j]) if '-' in str(s.get(c,'')) else np.nan
            J.append((i,int(x['eq']),int(x['id']),x['n'],x['pos'],bool(x['tit']),bool(x['dnp']),x['r'],f(s.get('minutes')),f(s.get('points')),f(s.get('rebounds')),f(s.get('assists')),mk('threePointFieldGoalsMade-threePointFieldGoalsAttempted',0),mk('threePointFieldGoalsMade-threePointFieldGoalsAttempted',1),mk('fieldGoalsMade-fieldGoalsAttempted',1),mk('freeThrowsMade-freeThrowsAttempted',1),f(s.get('steals')),f(s.get('blocks')),f(s.get('turnovers')),f(s.get('fouls'))))
G=pd.DataFrame(G,columns='id t tipo ses neutral notas h a hid aid ph pa lh la casa ou sp npbp'.split()).drop_duplicates('id'); G['t']=pd.to_datetime(G.t,utc=True); G['fecha']=G.t.dt.tz_convert('America/New_York').dt.strftime('%Y-%m-%d')
G.to_parquet('g.parquet')
P=pd.DataFrame(P,columns='id k w per clk sh sa tipo eq j1 j2 anota'.split()); P['w']=pd.to_datetime(P.w,utc=True,errors='coerce',format='ISO8601'); P.to_parquet('p.parquet')
J=pd.DataFrame(J,columns='id eq j n pos tit dnp r min pts reb ast tpm tpa fga fta stl blk tov pf'.split()).drop_duplicates(['id','j']); J.to_parquet('j.parquet')
print(len(G),len(P),len(J)); print(G.groupby(['ses','tipo']).agg(n=('id','size'),pb=('npbp',lambda x:(x>100).mean()),ini=('fecha','min'),fin=('fecha','max')))
print(P.w.notna().groupby(P.id.map(G.set_index('id').ses)).mean()); print(P.tipo.value_counts().head(60)); print(G.casa.value_counts()); print(G[G.notas!=''].notas.value_counts().head(40)); print(J[J.dnp].r.value_counts().head(30))
