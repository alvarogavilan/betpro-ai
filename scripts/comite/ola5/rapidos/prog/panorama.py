import sys; sys.path.insert(0,'/home/user/ag_datos/ola5/rapidos/prog')
from base import *
d=carga(cols='t ev dep comp inicio mid mn cid cs cn back lay res'.split())
d['liga']=d.comp.str.split('/').str[3]
d['f']=(d.inicio-d.t).dt.total_seconds()/60
print(d.groupby('dep').agg(ev=('ev','nunique'),merc=('mid','nunique'),fotos=('t','nunique'),fmed=('f','median'),liq=('res',lambda s:(s!='None').mean()),conback=('back',lambda s:s.notna().mean())).round(2).to_string())
g=d[~d.dep.isin(['horse_racing_race','greyhound_racing_race'])]
u=g.drop_duplicates('mid')
# nombre de mercado generalizado
u=u.assign(tip=[re.sub(r'\d+(\.\d+)?','#',m) for m in u.mn])
for dep,x in u.groupby('dep'):
    # sustituir nombres
    print('##',dep, x.tip.nunique()); print('  ligas:',x.groupby('liga').ev.nunique().sort_values(ascending=False).head(14).to_dict())
