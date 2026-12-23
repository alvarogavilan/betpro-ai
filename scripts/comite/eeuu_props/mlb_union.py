"""Une ESPN con StatsAPI: añade a res_<l>.pkl bases totales, sencillos, dobles, robos, orden real, y crea mlbctx.pkl con contexto por partido."""
import sys,gzip,json,pickle,unicodedata,re,collections; import pandas as pd
l=sys.argv[1]
N=lambda s:re.sub(r'[^a-z]','',re.sub(r'\b(jr|sr|ii|iii|iv)\b','',unicodedata.normalize('NFKD',s.lower()).encode('ascii','ignore').decode().replace('.',' ')))
AB={'LAA':108,'ARI':109,'BAL':110,'BOS':111,'CHC':112,'CIN':113,'CLE':114,'COL':115,'DET':116,'HOU':117,'KC':118,'LAD':119,'WSH':120,'NYM':121,'OAK':133,'ATH':133,'PIT':134,'SD':135,'SEA':136,'SF':137,'STL':138,'TB':139,'TEX':140,'TOR':141,'MIN':142,'PHI':143,'ATL':144,'CHW':145,'MIA':146,'NYY':147,'MIL':158}
G=collections.defaultdict(list); manos={}
for a in range(2023,2027):
    manos.update({int(k):v for k,v in json.load(open(f'rel_mlb_manos_{a}.json')).items()})
    for x in gzip.open(f'rel_mlb_{a}.jsonl.gz','rt'):
        g=json.loads(x); G[(g['home']['id'],g['away']['id'])].append((pd.Timestamp(g['t']).timestamp(),g))
R=pickle.load(open(f'res_{l}.pkl','rb')); p=pd.read_csv(f'part_{l}.csv',dtype=str); j=pd.read_csv(f'jug_{l}.csv.gz',dtype=str); J=j.groupby('e'); X={}; mal=0; tot=0; idm={}
for r in p.itertuples():
    if r.temp=='1' or r.hn not in AB or r.an not in AB: continue
    t=pd.Timestamp(r.t).timestamp(); c=[q for q in G[(AB[r.hn],AB[r.an])] if abs(q[0]-t)<5*3600 and str(q[1]['home']['r'])==str(r.hs).split('.')[0] and str(q[1]['away']['r'])==str(r.as_).split('.')[0]]
    if not c: mal+=1; continue
    g=min(c,key=lambda q:abs(q[0]-t))[1]; X[r.e]=g
    if r.e not in J.groups: continue
    nb={}
    for s in('home','away'):
        for b in g[s]['bat']: nb[(s,N(b[1]))]=b
        for b in g[s]['pit']: nb.setdefault((s,N(b[1])),b); 
    for k in J.get_group(r.e).itertuples():
        s='home' if k.eq==r.h else 'away'; tot+=1; b=nb.get((s,N(k.nombre)))
        if not b: 
            mal+=0; idm.setdefault('sin',[]).append(k.nombre); continue
        idm[k.quien]=b[0]
        if len(b)==16:
            PA,H,D,T,HR,SB,TB=b[4],b[6],b[7],b[8],b[9],b[14],b[15]
            for n,v in(('Total Bases',TB),('Total Singles Hit',H-D-T-HR),('Total Doubles Hit',D),('Total Stolen Bases',SB),('Total Home Runs Hit',HR),('PA',PA),('orden',int(b[2])),('Kb',b[13])): R[(r.e,k.quien,n)]=float(v)
            R[(r.e,k.quien,'tit')]=int(b[2])%100==0
pickle.dump(R,open(f'res_{l}.pkl','wb')); pickle.dump((X,idm,manos),open(f'mlbctx_{l}.pkl','wb'))
print('partidos',len(X),'sin cruce',mal,'jug',tot,'sin nombre',len(idm.get('sin',[])),collections.Counter(idm.get('sin',[])).most_common(5))
