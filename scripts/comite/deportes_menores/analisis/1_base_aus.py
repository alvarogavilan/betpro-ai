import pandas as pd,glob,os,re,json,gzip,math,pickle,collections,datetime as dt
from zoneinfo import ZoneInfo
A='bfds/docs/data/assets/'
W=pickle.load(open('ct.pkl','rb'))
# sedes
src=open('/home/user/wt-deportes-menores/scripts/comite/aus_viento/descarga.py').read()
S={}
for n,la,lo,te in re.findall(r"^sede\((?:'|\")(.*?)(?:'|\"),\s*(-?[\d.]+),\s*(-?[\d.]+)(?:,\s*(\d))?\)",src,re.M):
    for x in n.split('|'): S[x]=(float(la),float(lo),int(te or 0))
def dist(a,b,c,d):
    return math.hypot((a-c)*111,(b-d)*111*math.cos(math.radians(a)))
def tz(la,lo):
    if lo>166: return 'Pacific/Auckland'
    if lo<129: return 'Australia/Perth'
    if lo<138 and la>-26: return 'Australia/Darwin'
    if lo<141: return 'Australia/Adelaide'
    if la>-28.17: return 'Australia/Brisbane'
    return 'Australia/Sydney'
near={}
def tiempo(la,lo,ko):
    k=(la,lo)
    if k not in near: near[k]=sorted((dist(la,lo,*v['geo'][:2]),c) for c,v in W.items() if dist(la,lo,*v['geo'][:2])<=30)
    z=ko.astimezone(ZoneInfo(tz(la,lo)));f=z.date().isoformat();h=z.hour
    for d,c in near[k]:
        D=W[c]['dias'].get(f)
        if D and len(D[0])==24:
            hs=[x for x in range(h,h+3) if x<24]; pr=[x for x in range(h-3,h) if x>=0]
            g=lambda j,xs:[D[j][x] for x in xs if D[j][x] is not None]
            if not g(1,hs): continue
            return dict(viento=sum(g(1,hs))/len(g(1,hs))/1.609,lluvia=sum(g(0,hs)),previa=sum(g(0,pr)),temp=sum(g(3,hs))/len(g(3,hs)),km=round(d,1),hloc=h)
    return dict(hloc=h)
R=[]
for lg in('afl','nrl'):
    for f in glob.glob(f'viva/historico/hist_espn_{lg}/202[1-6]-*.jsonl.gz'):
        for l in gzip.open(f,'rt'):
            x=json.loads(l)
            if x.get('gl') is None: continue
            ko=dt.datetime.fromisoformat(x['fecha'].replace('Z','+00:00'))
            r=dict(lg=lg,ko=ko,local=x['local'],vis=x['visitante'],gl=x['gl'],gv=x['gv'],sede=x.get('sede'))
            s=S.get(x.get('sede'))
            if s: r.update(techo=s[2],**tiempo(s[0],s[1],ko))
            R.append(r)
E=pd.DataFrame(R).drop_duplicates(['lg','ko','local','vis'])
print(E.groupby(['lg',E.ko.dt.year]).agg(n=('gl','size'),t=('viento','count'),km=('km','median')))
E.to_pickle('espn.pkl')
def fecha(s):
    s=str(s)
    if re.match(r'\d{4}-\d\d-\d\d',s): return s[:10]
    p=s.split(' ')[0].split('/'); return f'{int(p[2]):04d}-{int(p[1]):02d}-{int(p[0]):02d}'
for lg in('AFL','NRL','AFLW','NRLW'):
    L=[]
    for f in sorted(glob.glob(A+lg+'_20*_All_Markets.csv')):
        d=pd.read_csv(f,low_memory=False); d['anio']=int(re.search(r'20\d\d',os.path.basename(f)).group()); L.append(d)
        print(os.path.basename(f),len(d),d.EVENT_ID.nunique(),fecha(d.EVENT_DATE.iloc[0]),fecha(d.EVENT_DATE.iloc[-1]))
    D=pd.concat(L,ignore_index=True); D['fecha']=D.EVENT_DATE.map({x:fecha(x) for x in D.EVENT_DATE.unique()}); D.to_pickle(lg+'.pkl')
    print(lg,D.shape); 
    if lg in('AFL','NRL'): print(sorted(D.HOME_TEAM.dropna().unique()),sorted(E[E.lg==lg.lower()].local.unique()))
    print(D[['BEST_BACK_PRICE_1_MIN_PRIOR','BEST_LAY_PRICE_1_MIN_PRIOR','IS_WINNER','HOME_SCORE','TOTAL_POINTS']].notna().mean().round(2).to_dict(), D.RUNNER_STATUS.value_counts().to_dict())
