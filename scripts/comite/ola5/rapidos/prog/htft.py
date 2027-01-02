import sys; sys.path.insert(0,"/home/user/ag_datos/ola5/rapidos/prog")
from util import *
net=lambda q:1+(q-1)*(1-COM)
a=pd.read_parquet(D+'_mod.parquet'); z=pd.read_parquet(D+'_mod0.parquet',columns=['cid','pj','pm']).rename(columns={'pj':'pj0','pm':'pm0'})
a=a[a.tipo.eq('Half-time/full-time')&a.dep.eq('basketball_match')].merge(z,on='cid'); a['ev0']=a.pm0*net(a.back0)-1
s=a[(a.ev0>=.03)&(a.vb0>=5)&(a.falt0-a.falt>=20)].copy(); s['clv']=s.pj*net(s.back0)-1; s['g0']=np.where(s.y==1,net(s.back0)-1,-1.)
print(s.groupby('cs').agg(n=('ev','size'),q=('back0','median'),lay0=('lay0','median'),pj0=('pj0','median'),pj=('pj','median'),back=('back','median'),lay=('lay','median'),clv=('clv','mean'),y=('y','mean')).round(3).to_string())
print(s[s.y.notna()&(s.ep!='C')].groupby('ep').g0.agg(['size','mean'])); print(s.sort_values('clv').tail(8)[['liga','cn','back0','lay0','back','lay','pj0','pm0','pj','y']].to_string())
