import sys;sys.path.insert(0,'/home/user/ag_datos/ola4/futbol')
from comun import *
G=pd.read_pickle(O+'guarda_ap2.pkl');z=pd.read_pickle(O+'ap2.pkl')
for nom in('AP2 total ganancia prevista >= 0','AP2 hándicap ganancia prevista >= 0'):
    b=G[nom];b=b[b.fase!='C'].copy();z2=z.loc[b.i];tot='total' in nom
    b['mov']=((z2.lam-z2.lam0) if tot else (z2.S-z2.S0)).values;b['mg']=(1/z2.qo0+1/z2.qu0).values if tot else (1/z2.qh0+1/z2.qa0).values
    print('\n',nom,len(b));d=b.r.groupby([b.fase,b.casa]).agg(['size','mean']).round(3);print(d.to_string())
    print('|mov|',b.groupby(pd.cut(b.mov.abs(),[0,.1,.25,.5,.75,3])).agg(n=('r','size'),roi=('r','mean'),cl=('cl','mean')).round(3).to_string())
    print('margen apertura',b.mg.describe().round(3).to_dict());print(b.groupby(pd.cut(b.mg,[1,1.03,1.05,1.07,1.09,1.15])).agg(n=('r','size'),roi=('r','mean'),cl=('cl','mean')).round(3).to_string())
    print(b.groupby('s').agg(n=('r','size'),roi=('r','mean'),cl=('cl','mean')).round(3).to_string());print(b.groupby('liga').agg(n=('r','size'),roi=('r','mean'),cl=('cl','mean')).round(2).sort_values('n').tail(22).to_string())
    print('q',b.q.describe().round(2).to_dict())
zz=z[(z.f>='2023-10-01')&(z.f<'2026-01-01')];print('margen normal',(1/zz.qo0+1/zz.qu0).describe().round(3).to_dict(),(1/zz.qh0+1/zz.qa0).describe().round(3).to_dict())
