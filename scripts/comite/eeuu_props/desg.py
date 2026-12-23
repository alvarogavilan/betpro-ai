import sys; from com import *
l=sys.argv[1]; th=float(sys.argv[2]); d=pd.read_pickle(f'mod_{l}.pkl'); d=d[d.pm.notna()]
for f in 'EL':
    x=d[d.fase==f]; o=x[x.evo>th].assign(lado='o'); u=x[x.evu>th].assign(lado='u'); a=pd.concat([o,u]); a['p']=np.where(a.lado=='o',a.oo,a.ou); a['g']=np.where(a.lado=='o',gan(a.y.values,a.lo.values,a.oo.values,'o'),gan(a.y.values,a.lo.values,a.ou.values,'u'))
    print(f); 
    for k,g in a.groupby(['tipo','lado']):
        if len(g)>=30: n,m,zz=z(g.g,g.e); print(f'   {k[0][:26]:26s} {k[1]} n {n:5d} part {g.e.nunique():4d} cuota {g.p.mean():5.2f} ROI {m*100:+6.1f} z {zz:+.1f}')
