import json,gzip,pandas as pd
E=json.load(gzip.open('arb/estado.json.gz','rt')); H=set(E['hechos']); print('ultimo',E['ultimo'],len(H))
A=json.load(gzip.open('arb/estado_af.json.gz','rt')); print('af',A['ultimo'],A['liga'].get('2026'),E['liga'].get('2026'))
g=pd.read_parquet('dl/hoop/mbb_2027.parquet'); g=g[g.status_type_completed==True].copy()
g['t']=pd.to_datetime(g.date,utc=True); g['et']=g.t.dt.tz_convert('America/New_York'); g['d']=g.et.dt.date.astype(str); g['h']=g.et.dt.hour+g.et.dt.minute/60
g['ok']=g.game_id.astype(str).isin(H)
x=g[(g.d>='2026-12-10')&(g.d<='2026-12-31')]
print(x.groupby('d').ok.agg(['size','sum']).T.to_string())
f=x[(~x.ok)&(x.d>='2026-12-15')]; print(len(f),'por hora ET',f.groupby(f.h//1).size().to_dict()); print('todos por hora',x[x.d>='2026-12-15'].groupby(x.h//1).ok.agg(['size','sum']).to_string())
print(f[['d','h','home_display_name','away_display_name']].to_string()[:3500])
