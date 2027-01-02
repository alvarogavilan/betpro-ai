import pandas as pd,numpy as np
B='/home/user/ag_datos/ola6/mesa/'
d=pd.read_pickle(B+'cuotas.pkl'); e=pd.read_pickle(B+'enlace.pkl').set_index('k')
m=d[d.market=='ML'].groupby(['event_key','observed_at']).decimal_odds.agg(['count','min','max',lambda x:(1/x).sum()-1]); m.columns=['n','min','max','marg']
print('filas por foto ML',m.n.value_counts().to_dict()); print('margen ML',m[m.n==2].marg.describe().round(3).to_dict())
print('ML sin las dos',(m.n!=2).sum(),'iguales exactas (1,83-1,83)',((m['min']==m['max'])&(m.n==2)).mean().round(3))
for k in('Spread','Totals'):
    g=d[d.market==k].groupby(['event_key','observed_at','selection' if k=='Totals' else 'event_key']).line.nunique() if 0 else None
    x=d[d.market==k]; h=x.groupby(['event_key','observed_at',x.line.abs()]).decimal_odds.agg(['count',lambda z:(1/z).sum()-1]); h.columns=['n','marg']; print(k,'margen',h[h.n==2].marg.describe().round(3).to_dict()); print(k,'líneas',x.line.value_counts().head(14).to_dict())
    print(k,'líneas por foto',x.groupby(['event_key','observed_at']).line.nunique().value_counts().to_dict())
o=d.observed_at.map(pd.Timestamp); ini=d.event_key.map(e.ini); cub=d.event_key.map(e.cubo)
mn=(cub-o).dt.total_seconds()/60; print('fotos por minutos hasta cubo',pd.cut(mn.groupby([d.event_key,d.observed_at]).first(),[-9999,-30,0,15,60,180,360,720,1440,9999]).value_counts(sort=False).to_dict())
r=(ini-o.map(lambda t:t.timestamp()))/60; r=r[r.notna()]; print('enlazados: fotos tras hora real',(r.groupby([d.event_key,d.observed_at]).first()<=0).sum())
# repetidos: mismos jugadores mismo dia
k=e.assign(p=[tuple(sorted(x)) for x in zip(e.s0,e.s1)],dia=e.cubo.dt.date).groupby(['p','dia']).size(); print('cruces mismo dia',k.value_counts().to_dict())
q=e.assign(p=[tuple(sorted(x)) for x in zip(e.s0,e.s1)]).sort_values(['p','cubo']); dd=q.groupby('p').cubo.diff().dt.total_seconds()/60; print('mismo cruce a <=60 min (posible partido reprogramado duplicado):',(dd<=60).sum())
s=e[e.nc>0]; print('mismo resultado usado por >1 evento:',s.i.duplicated(keep=False).sum()); print('y=0,5:',(s.y==.5).sum())
mv=d.sort_values('observed_at').groupby(['event_key','market','selection','line'],dropna=False).decimal_odds.agg(['first','last','count']); mv=mv[mv['count']>1]; print('con 2+ fotos',len(mv),'que cambian',(mv['first']!=mv['last']).mean().round(3))
