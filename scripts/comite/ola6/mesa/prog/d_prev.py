import pandas as pd,json,glob
B='/home/user/ag_datos/ola6/mesa/'
d=pd.read_pickle(B+'cuotas.pkl'); e=pd.read_pickle(B+'enlace.pkl').set_index('k')
x=d[d.market.isin(['ML','Spread'])].copy(); x['s0']=x.event_key.map(e.s0); r=x.raw_json.map(json.loads); h=r.map(lambda z:float(z['home'])); a=r.map(lambda z:float(z['away'])); n=h!=a
es=(x.decimal_odds-h).abs()<.002
print('s0 es local:',(es[n]==(x.selection==x.s0)[n]).mean(), n.sum())
print('linea cambia de signo entre fotos',(x[x.market=='Spread'].groupby('event_key').line.nunique()>1).sum())
c=0;t=0
for f in glob.glob(B+'x/tt/gmalbert_table-tennis/data/flashscore/2026-10-*/matches.json'):
    for m in json.load(open(f))['matches']: t+=1;c+=bool(m['sets']); ej=m['sets'] or None
print('flash con puntos por set',c,t)
s=pd.read_pickle('/home/user/datos_mesa/setka.pkl'); s=s[(s.ini>=1790553600)&(s.ini<1793232000)]
print(s[['y','ro3.5','ro4.5','rha','rhb']].sample(8,random_state=1)); print(pd.crosstab(s.y,[s.rha,s.rhb]))
