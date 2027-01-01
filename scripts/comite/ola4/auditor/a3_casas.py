import numpy as np,pandas as pd,json,gzip,collections
F=pd.read_pickle('partidos.pkl').set_index('id'); L=pd.read_pickle('lineas.pkl'); L=L[L.to>4].copy(); L['y']=L.id.map(F.y); F['tot']=F.gl+F.gv
g=lambda p,a,b:sum(x or 0 for x in p[a:b]); F['e3']=[g(v,0,3)+g(l,0,3) for v,l in zip(F.pv,F.pl)]
for y in(2021,2022,2023,2024):
    W=L[(L.y==y)&~L.casa.str.contains('Live')].pivot_table(index='id',columns='casa',values='to'); ref='Bet365' if y<2024 else 'ESPN BET'
    print(y,'frente a',ref,{c:(len(d),f'igual {100*(d==0).mean():.0f}%',f'|dif|≥1: {100*(d.abs()>=1).mean():.0f}%') for c in W if c!=ref for d in [(W[c]-W[ref]).dropna()] if len(d)>20})
print('\ncuotas distintas entre casas 2024 (Menos):'); W=L[(L.y==2024)].pivot_table(index='id',columns='casa',values='qu'); print(W.corr().round(2).to_string()); print(W.describe().round(2).to_string())
E=L[L.casa=='ESPN BET'].set_index('id')
for y in(2024,2025):
    q=E[E.y==y].join(F[['tot','e3','gl','gv','t','sn','h','a','viento','tmp']]); q['banda']=pd.cut(q.to,[0,8,9,10,11,12,20]); print(y); print(q.groupby('banda',observed=True).agg(n=('to','size'),linea=('to','mean'),carreras=('tot','mean'),e3=('e3','mean'),apert=('ato','mean'),qu=('qu','mean'),menos=('tot',lambda s:(s<q.to[s.index]).mean())).round(2).to_string())
    print(q[q.to>=13][['t','a','h','sn','to','ato','qo','qu','ml','mv','gl','gv','e3','viento','tmp']].head(25).to_string())
    m=q.ml.where(q.ml<0,-100*100/q.ml); print('ganador local cuota |≥300|:',(q.ml.abs()>=300).sum(),'corr prob-local y margen',np.corrcoef(np.where(q.ml<0,-q.ml/(100-q.ml),100/(100+q.ml)),q.gl-q.gv)[0,1].round(2))
# ¿en temporada regular la fila previa también es copia de la Live en 2025?
c=collections.Counter()
for l in gzip.open('/home/user/datos/mlb/espn_odds.jsonl.gz','rt'):
    r=json.loads(l)
    if r['fecha'][:4]!='2025': continue
    o={x['provider']['name']:x for x in r['odds']}; a,b=o.get('ESPN BET'),o.get('ESPN BET - Live Odds')
    if a and b and a.get('overUnder'): k='prim' if r['fecha'][5:10]<'03-18' else 'reg'; c[k,'n']+=1; c[k,'igual']+=a['overUnder']==b.get('overUnder')
print(c)
