import sys; sys.path.insert(0,'/home/user/ag_datos/ola4/auditor'); from a6_base import *
import gzip,collections
M=[json.loads(l) for l in gzip.open('/home/user/ag_datos/prim/hockeybeis__primavera.jsonl.gz','rt')]; M=[m for m in M if m['q']=='p' and 2021<=m['temp']<=2025]
d=collections.Counter((m['fecha'],e) for m in M for e in(m['h'],m['a'])); dd={m['pk'] for m in M if d[m['fecha'],m['h']]>1 or d[m['fecha'],m['a']]>1}
F['ss']=F.pk.isin(dd); li=linea(); F['cl']=F.id.isin(li.index); print(F.groupby(['y','ss']).cl.agg(['size','sum']).unstack().to_string())
D=pd.read_pickle(A+'D.pkl'); print('con línea y dividido, en tabla',int(D.pk.isin(dd).sum()), 'faltan en la tabla por campo sin orientación:',F[F.cl&~F.sede.isin(AZ)].sn.value_counts().head(8).to_dict()); print('partidos con línea',int(F.cl.sum()),'acortados',int((F.cl&(F.entv<9)).sum()),'sin normales/campo',int(F.cl.sum()-len(D)-(F.cl&(F.entv<9)).sum()))
# nombres de campo en ESPN frente al motor
S=F.groupby(['sede','sn','sespn'],dropna=False).agg(n=('id','size'),a=('y','min'),b=('y','max')).reset_index(); S.to_csv(A+'nombres.csv',index=False); json.dump([[x.sede,x.sespn if isinstance(x.sespn,str) else None,int(x.n),int(x.a),int(x.b),x.sn] for x in S.itertuples()],open(A+'nombres.json','w'))
json.dump([dict(id=x.id,t=x.t.strftime('%Y-%m-%dT%H:%M:%S.000Z'),sede=x.sede,T=x['T'],w=x.w,l=x.l,P=x.P) for _,x in D.iterrows()],open(A+'casos.json','w'))
