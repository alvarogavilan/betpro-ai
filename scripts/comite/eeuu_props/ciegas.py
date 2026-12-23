import sys; from com import *
l=sys.argv[1]; cortes=sys.argv[2:4]
d,R=carga(l); d=d[d.y.notna()&d.lo.notna()&d.oo.notna()&d.ou.notna()].drop_duplicates(['e','prov','tipo','quien','lo'])
if l.startswith('mlb'):
    t=[R.get((e,q,'tit'),1) for e,q in zip(d.e,d.quien)]; d=d[np.array([x is not False for x in t])]
d['fase']=np.where(d.f<cortes[0],'E',np.where(d.f<cortes[1],'L','C'))
print(d.groupby('fase').e.nunique().to_dict())
for tp,g in d.groupby('tipo'):
    if (g.fase!='C').sum()<300: continue
    for s in 'ou':
        x=fila(g,'EL',s); print(f"{tp[:36]:36s} {s} E {x[0]:6d} {x[1]*100:+6.1f} {x[2]:+5.1f}  L {x[3]:6d} {x[4]*100:+6.1f} {x[5]:+5.1f}")
