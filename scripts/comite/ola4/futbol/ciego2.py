import sys;sys.path.insert(0,'/home/user/ag_datos/ola4/futbol')
from comun import *
G=pd.read_pickle(O+'guarda_ap2.pkl');z=pd.read_pickle(O+'ap2.pkl');b=G['AP2 total ganancia prevista >= 0'].copy();z2=z.loc[b.i];b['mov']=(z2.lam-z2.lam0).abs().values;b['to0']=z2.to0.values;b['to']=z2.to.values
c=b[b.fase=='C']
def w(t,x,k='r'):r=est(x.f,x[k]);print(f'{t:42s} n{r[0]:5d} {100*r[1]:+6.1f}% z{r[2]:+5.2f}')
w('CIEGO 2026',c);w('  sin correcciones > 0,75 goles',c[~(c.mov>.75)]);w('  contra el cierre',c[c.cl.notna()],'cl')
zc=z[(z.f>='2026-01-01')];print('  control 2026: Más',round(100*zc.aO.mean(),1),'Menos',round(100*zc.aU.mean(),1))
for q,x in c.groupby(c.f.dt.to_period('Q')):w('  '+str(q),x)
for q,x in c.groupby('s'):w('  lado '+q,x)
for q,x in c.groupby(pd.cut(c.mov,[-1,.1,.25,.5,.75,3])):w('  mov '+str(q),x);w('     cierre',x,'cl')
for q,x in c.groupby('casa'):w('  '+q,x)
for u in(.02,.04):w(f'  ganancia prevista >= {u}',c[c.ev>=u])
