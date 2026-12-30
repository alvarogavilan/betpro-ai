"""Partidos de primavera con línea + viento GFS de la víspera. Uso: tabla.py <espn.jsonl.gz> <primavera.jsonl.gz> <cache.json> <salida.pkl> [manana]: sin nada, pasada de las 12 UTC de la víspera; con «manana», la de las 06 UTC del mismo día (hora de EE. UU.)"""
import sys,os,json,gzip,re,urllib.request,numpy as np,pandas as pd,eccodes as ec
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','hockey_beisbol')); from motor import am,total
ES,PR_,CF,OUT=sys.argv[1:5]; MA='manana' in sys.argv; HH='06' if MA else '12'; CA=json.load(open(CF)) if os.path.exists(CF) else {}
fl=lambda x:np.nan if x in(None,'') else 100. if x=='EVEN' else float(x)
CASAS=['Bet365','ESPN BET','DraftKings','Caesars Sportsbook (New Jersey)','MGM','Unibet','Westgate','Caesars Sportsbook','DraftKings (old)','BetfairSportsbook','PointsBet']
al=lambda s:{'Cleveland Indians':'Cleveland Guardians','Athletics':'Oakland Athletics'}.get(s,s); I={}
for l in gzip.open(PR_,'rt'):
    r=json.loads(l)
    if r['q']=='p': I.setdefault((r['fecha'],al(r['h'])),[]).append(r)
X=[];sin=0
for l in gzip.open(ES,'rt'):
    r=json.loads(l); c={o['provider']['name']:o for o in r['odds'] if o.get('overUnder') and o.get('overOdds') and o.get('underOdds') and float(o['overUnder'])>5}; p=next((p for p in CASAS if p in c),None)
    if not p: continue
    t=pd.Timestamp(r['fecha']); k=[x for x in I.get((t.tz_convert('America/Phoenix').strftime('%Y-%m-%d'),al(r['local'])),[]) if x['rl']==r['gl'] and x['rv']==r['gv']]
    if len(k)!=1: sin+=1; continue
    o,g=c[p],k[0]; X.append(dict(id=r['id'],t=t,y=t.year,h=r['local'],gl=r['gl'],gv=r['gv'],comp=len(r['periodos']['v'])>=9,casa=p,to=float(o['overUnder']),qo=fl(o['overOdds']),qu=fl(o['underOdds']),sede=str(g['sede']),sn=g['sn'],lat=g['lat'],lon=g['lon'],edo=g['edo'],vto=g['viento']))
D=pd.DataFrame(X).drop_duplicates('id').sort_values('t').reset_index(drop=True); D['qo'],D['qu']=am(D.qo.values),am(D.qu.values); ok=(1/D.qo+1/D.qu).between(1,1.13); D['z']=np.where(ok&D.comp,D.gl+D.gv-D.to,np.nan); D['uM'],D['uO']=total(D.z.values,D.qo.values,D.qu.values)
print('con línea y casados',len(D),'sin casar',sin,'(incluye los de temporada)',D.groupby('y').z.count().to_dict())
ini=D.t.dt.round('h'); run=(D.t-pd.Timedelta(hours=8)).dt.normalize()+pd.Timedelta(hours=6 if MA else -12); D['run']=run.dt.strftime('%Y%m%d'); D['f']=((ini-run)/pd.Timedelta(hours=1)).astype(int)
def leer(u,rg=None): return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':rg} if rg else {}),timeout=60).read()
def campo(k):
    ru,f=k; q=D[(D.run==ru)&(D.f==f)&D.lat.notna()]; q=q[~q.id.isin(CA)]
    if not len(q): return
    sub='atmos/' if ru>='20210322' else ''
    u=f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{ru}/{HH}/{sub}gfs.t{HH}z.pgrb2.0p25.f{f:03d}'; Z=None
    for _ in range(3):
        try:
            L=leer(u+'.idx').decode().splitlines(); i=next(i for i,l in enumerate(L) if ':UGRD:10 m above ground' in l); a,m,b=[int(L[i+j].split(':')[1]) for j in(0,1,2)]; B=leer(u,f'bytes={a}-{b-1}'); Z=[]
            for w in(B[:m-a],B[m-a:]): h=ec.codes_new_from_message(w); Z.append(ec.codes_get_values(h).reshape(721,1440)); ec.codes_release(h)
            break
        except Exception as e: Z=None; er=e
    if Z is None: print('fallo',k,er); return
    for r in q.itertuples():
        y,x=(90-r.lat)*4,(r.lon%360)*4; i,j=int(y),int(x); p,w=y-i,x-j; CA[r.id]=[float(z[i,j]*(1-p)*(1-w)+z[i+1,j]*p*(1-w)+z[i,(j+1)%1440]*(1-p)*w+z[i+1,(j+1)%1440]*p*w)*2.23694 for z in Z]
K=sorted({(r.run,r.f) for r in D[D.y>=2021].itertuples()}); print('campos',len(K),flush=True)
with ThreadPoolExecutor(16) as e: list(e.map(campo,K))
json.dump(CA,open(CF,'w')); D['u']=[CA.get(i,[np.nan]*2)[0] for i in D.id]; D['v']=[CA.get(i,[np.nan]*2)[1] for i in D.id]; D.to_pickle(OUT); print('con viento',D.u.notna().groupby(D.y).sum().to_dict()); print(D.groupby(['edo','sn','sede']).agg(n=('z','count'),v=('u','count')).sort_values('n',ascending=False).head(45).to_string())
