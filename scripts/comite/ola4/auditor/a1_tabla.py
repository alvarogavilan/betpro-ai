"""Auditor · tabla propia desde crudos: partidos de primavera (StatsAPI) + todas las casas de ESPN"""
import gzip,json,re,collections,numpy as np,pandas as pd
num=lambda x:np.nan if x in(None,'','OFF') else 100. if str(x).upper()=='EVEN' else float(x)
def dec(a):
    a=num(a)
    if a!=a or a==0: return np.nan
    return 1+a/100 if a>=100 else 1+100/-a if a<=-100 else np.nan
nm=lambda s:re.sub('[^a-z]','',(s or '').lower()).replace('clevelandindians','clevelandguardians').replace('oaklandathletics','athletics')
M=[json.loads(l) for l in gzip.open('/home/user/ag_datos/prim/hockeybeis__primavera.jsonl.gz','rt')]; M=[m for m in M if m['q']=='p' and m['temp']>=2021]
idx=collections.defaultdict(list)
for m in M: idx[(nm(m['h']),nm(m['a']))].append(m)
F=[];L=[];c=collections.Counter()
for l in gzip.open('/home/user/datos/mlb/espn_odds.jsonl.gz','rt'):
    r=json.loads(l); t=pd.Timestamp(r['fecha'])
    if not('2021'<=r['fecha'][:4] and (t.month,t.day)<(4,10)): continue
    # casar por equipos y hora (no por marcador)
    k=[(abs((pd.Timestamp(m['hora'])-t).total_seconds())/3600,m) for m in idx[(nm(r['local']),nm(r['visitante']))]]; k=sorted([x for x in k if x[0]<14],key=lambda x:x[0])
    if not k: c['sin casar (temporada o rival)']+=1; continue
    h,m=k[0]; c['casados']+=1; c['marcador distinto']+=(m['rl'],m['rv'])!=(r['gl'],r['gv']); c['hora difiere >1h']+=h>1; c['varios candidatos']+=len(k)>1
    ev,eh=m['ea'],m['eh']
    F.append(dict(id=r['id'],pk=m['pk'],tipo=m['tipo'],t=t,tm=pd.Timestamp(m['hora']),dif=h,y=t.year,h=r['local'],a=r['visitante'],gl=r['gl'],gv=r['gv'],rl=m['rl'],rv=m['rv'],est=m['est'],sede=str(m['sede']),sn=m['sn'],sespn=r['sede'],lat=m['lat'],lon=m['lon'],edo=m['edo'],techo=m['techo'],prog=m['prog'],entv=len(r['periodos']['v']),entl=len(r['periodos']['l']),nv=sum(x is not None for x in ev),pv=r['periodos']['v'],pl=r['periodos']['l'],tmp=m['tmp'],viento=m['viento'],cond=m['cond']))
    for o in r['odds']:
        op,cu,cl=(o.get(x) or {} for x in('open','current','close')); g=lambda d,x:dec((d.get(x) or {}).get('american')); tt=lambda d:num(re.sub('[^0-9.]','',str((d.get('total') or {}).get('american') or '')) or None)
        L.append(dict(id=r['id'],casa=o['provider']['name'],to=num(o.get('overUnder')),qo=dec(o.get('overOdds')),qu=dec(o.get('underOdds')),ato=tt(op),aqo=g(op,'over'),aqu=g(op,'under'),cto=tt(cu),cqo=g(cu,'over'),cqu=g(cu,'under'),clto=tt(cl),clqo=g(cl,'over'),clqu=g(cl,'under'),ml=num(o.get('homeTeamOdds',{}).get('moneyLine')),mv=num(o.get('awayTeamOdds',{}).get('moneyLine')),amL=num(((o.get('homeTeamOdds',{}).get('open') or {}).get('moneyLine') or {}).get('american'))))
F=pd.DataFrame(F); L=pd.DataFrame(L); print(dict(c)); print('ids repetidos',F.id.duplicated().sum(),'pk repetidos',F.pk.duplicated().sum())
F.to_pickle('partidos.pkl'); L.to_pickle('lineas.pkl'); print(F.groupby('y').size().to_dict(),F.tipo.value_counts().to_dict(),F.est.value_counts().to_dict())
L['y']=L.id.map(F.set_index('id').y); print(L[L.to>4].groupby(['y','casa']).agg(n=('to','size'),cuota=('qu','count'),apert=('ato','count'),cuap=('aqu','count'),med=('to','median'),sd=('to','std'),sda=('ato','std'),cerr=('clto','count')).round(2).to_string())
