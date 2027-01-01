import sys; sys.path.insert(0,'/home/user/ag_datos/ola4/auditor'); from a6_base import *
import gzip,re,collections
ids=set(F.id); M=[json.loads(l) for l in gzip.open('/home/user/ag_datos/prim/hockeybeis__primavera.jsonl.gz','rt')]; M=[m for m in M if m['q']=='p' and 2021<=m['temp']<=2025]; ini={}
R=[json.loads(l) for l in gzip.open('/home/user/datos/mlb/espn_odds.jsonl.gz','rt')]; out=[]
for r_ in R:
    if r_['id'] in ids or not '2021'<=r_['fecha'][:4]<='2025' or r_['fecha'][5:]>='04-08': continue
    t=pd.Timestamp(r_['fecha']); k=[m for m in M if abs((pd.Timestamp(m['hora'])-t).total_seconds())<=3*3600 and {m['rl'],m['rv']}=={r_['gl'],r_['gv']} and (re.sub('[^a-z]','',m['h'].lower())[-6:] in re.sub('[^a-z]','',r_['local'].lower()) or re.sub('[^a-z]','',m['a'].lower())[-6:] in re.sub('[^a-z]','',r_['visitante'].lower()))]
    o=[x for x in r_['odds'] if 'Live' not in x['provider']['name'] and (x.get('overUnder') or 0)>5 and x.get('underOdds')]
    out.append((r_['fecha'],r_['visitante'],r_['local'],r_['sede'],r_['gv'],r_['gl'],len(k),k[0]['tipo'] if k else '',(k[0]['a'],k[0]['h'],k[0]['sn']) if k else '',o[0]['overUnder'] if o else None))
X=pd.DataFrame(out,columns='t a h sede gv gl n tipo sa linea'.split()); print(len(X),'con partido de primavera',int((X.n>0).sum()),'y con línea',int(((X.n>0)&X.linea.notna()).sum())); print(X[X.n>0].head(25).to_string()); Y=X[X.a.str.contains('SS|quad',case=False)|X.h.str.contains('SS|quad',case=False)]; print('divididos por nombre',len(Y),'con línea',Y.linea.notna().sum()); print(Y.head(8).to_string())
d=collections.Counter((m['fecha'],e) for m in M for e in(m['h'],m['a'])); dd=[m for m in M if d[m['fecha'],m['h']]>1 or d[m['fecha'],m['a']]>1]; E={(f.pk) for f in F.itertuples()}; print('partidos de equipos divididos en StatsAPI',len(dd),'de ellos en ESPN',sum(m['pk'] in E for m in dd))
