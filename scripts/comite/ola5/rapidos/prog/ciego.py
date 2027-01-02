import sys; sys.path.insert(0,"/home/user/ag_datos/ola5/rapidos/prog")
from util import *
net=lambda q:1+(q-1)*(1-COM)
u=cargar(); u=u[u.y.notna()]; u['g']=np.where(u.y==1,net(u.back)-1,-1.)
def pr(n,x,g='g'):
    for e in 'ELC':
        y=x[x.ep==e]; r,k,z=z_ev(y,g); print(n,e,f'n={k} ROI={r:+.3f} z={z:.2f} zdia={z_dia(y,g):.2f} acierto={y.y.mean():.3f} q={y.back.mean():.2f}')
pr('R1',u[(u.dep=='cricket_match')&(u.tipo=='Match winner (including super over)')&(u.cs=='home')&u.back.between(1.6,2.0999)&(u.vb>=5)])
pr('R2',u[(u.dep=='ice_hockey_match')&(u.liga=='nhl')&(u.tipo=='Winner (only regular time)')&(u.rol=='draw')&(u.vb>=5)])
a=pd.read_parquet(D+'_mod.parquet'); z=pd.read_parquet(D+'_mod0.parquet',columns=['cid','pm']).rename(columns={'pm':'pm0'}); a=a.merge(z,on='cid')
x=a[(a.dep=='basketball_match')&(a.tipo=='T # / T # (including overtime)')&(a.vb0>=5)&a.back0.between(1.01,60)&(a.falt0-a.falt>=20)&(a.pm0*net(a.back0)-1>=.03)&a.y.notna()].copy(); x['g0']=np.where(x.y==1,net(x.back0)-1,-1.); pr('R3',x,'g0')
# trampa de la hora
L=[]
d=carga(cols='t ev dep inicio cid back lay cs'.split()); d=d[d.cs.isin(['home','away'])]; ul=pd.read_parquet(D+'_ult.parquet',columns=['cid','t','p','tipo']).rename(columns={'t':'ts'})
d=d[(d.t<=d.inicio)]; d=d[d.t==d.groupby('ev').t.transform('max')]; m=d.merge(ul,on='cid'); m['pn']=(1/m.back+1/m.lay)/2
m=m[m.tipo.str.startswith('Winner')]; k=m.groupby('dep').apply(lambda s:pd.Series({'ev':s.ev.nunique(),'foto insegura':(s.t!=s.ts).mean(),'cambio>5pts si insegura':((s.pn-s.p).abs()[s.t!=s.ts]>.05).mean()})).round(3); print(k.to_string())
