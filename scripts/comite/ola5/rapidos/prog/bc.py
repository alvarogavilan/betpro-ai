import sys; sys.path.insert(0,"/home/user/ag_datos/ola5/rapidos/prog")
from util import *
lg=lambda p:np.log(p/(1-p)); net=lambda q:1+(q-1)*(1-COM)
c='ev dep tipo liga rol cid mid back vb lay pj pm pe y ep dia falt'.split()
a=pd.read_parquet(D+'_mod.parquet',columns=c+['L','S','T']); z=pd.read_parquet(D+'_mod0.parquet',columns=['cid','back0','pj','pm','vb0','falt0']).rename(columns={'pj':'pj0','pm':'pm0'})
a=a.merge(z,on='cid',how='left')
a['g']=np.where(a.y.isna(),np.nan,np.where(a.y==1,net(a.back)-1,-1)); a['g0']=np.where(a.y.isna(),np.nan,np.where(a.y==1,net(a.back0)-1,-1))
ok=(a.vb>=5)&a.back.between(1.01,60); ok0=(a.vb0>=5)&a.back0.between(1.01,60)&(a.falt0-a.falt>=20)
R=[]
def mide(nom,m,g='g'):
    x=a[m&a[g].notna()&(a.ep!='C')]
    for k in (['dep','tipo'],['dep'],[]):
        for key,w in (x.groupby(k) if k else [((),x)]):
            o=[]
            for e in 'EL':
                s=w[w.ep==e]; o+=list(z_ev(s,g)) if len(s) else [np.nan,0,0]
            R.append((nom,'|'.join(key) if k else 'TODO',*o))
evm=a.pm*net(a.back)-1; eve=a.pe*net(a.back)-1
for t in (0,.03,.07): mide(f'B2 u={t}',ok&(evm>=t)); mide(f'B3 u={t}',ok&(eve>=t))
dm=lg(a.pm)-lg(a.pm0); dj=lg(a.pj)-lg(a.pj0); va=a.back0.notna()&(a.falt0-a.falt>=20)
mide('C1 viejo',ok&va&(dm>=.1)&(dj.abs()<.02)); mide('C1 viejo2',ok&va&(dm>=.2)&(dj<dm/3))
for t in (.1,.2): mide(f'C2 seguir {t}',ok&va&(dj>=t)); mide(f'C2 contra {t}',ok&va&(dj<=-t))
ev0=a.pm0*net(a.back0)-1
for t in (0,.03,.07): mide(f'C3 1ª foto u={t}',ok0&(ev0>=t),'g0')
r=pd.DataFrame(R,columns='regla celda rE nE zE rL nL zL'.split()); r.to_csv('/home/user/ag_datos/ola5/rapidos/salidas/bc.csv',index=False)
v=r[(r.nE>=30)&(r.nL>=20)]; print('variantes con muestra',len(v)); print('PASAN'); print(v[(v.zE>=1)&(v.zL>=1)].round(3).to_string())
print(r[r.celda=='TODO'].round(3).to_string()); print(r[~r.celda.str.contains('\\|')&r.regla.isin(['B2 u=0.03','B3 u=0.03','C1 viejo','C3 1ª foto u=0.03'])&(r.celda!='TODO')].round(3).to_string())
# C3 valor de cierre
x=a[va&a.pm0.notna()].copy(); x['e']=lg(x.pm0)-lg(x.pj0); x['dj']=lg(x.pj)-lg(x.pj0); x['clv']=x.pj*net(x.back0)-1; x['ev0']=ev0
Q=[]
for key,w in x.groupby(['dep','tipo']):
    if w.ev.nunique()<80: continue
    w=w[w.e.abs()<2]; b=(w.e*w.dj).sum()/(w.e**2).sum(); s=w[(w.ev0>=.03)&(w.vb0>=5)]
    Q.append(('|'.join(key),w.ev.nunique(),b,w.e.std(),s.ev.nunique(),s.groupby('ev').clv.mean().mean() if len(s) else np.nan))
q=pd.DataFrame(Q,columns='celda n pend sd_e n_ap clv'.split()).sort_values('clv',ascending=False); q.to_csv('/home/user/ag_datos/ola5/rapidos/salidas/c3_clv.csv',index=False); print('tipos',len(q),'clv>0 con n>=40:',((q.clv>0)&(q.n_ap>=40)).sum()); print(q[q.n_ap>=40].head(20).round(3).to_string()); print('pendiente mediana',q.pend.median())
