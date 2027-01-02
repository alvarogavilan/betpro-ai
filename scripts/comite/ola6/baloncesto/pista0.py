import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from base import *
D,C=datos(); D['f']=np.where(D.temp<=2019,1,2); D['q']=D.qu.where(D.qu.between(1.6,2.3),1.909); val=D.to.between(90,220)&(D.pts>=70)
D['z']=(D.pts-D.to).clip(-45,45); D['u']=liq(D.pts,D.to,D.q); us=(val&D.neu.astype(bool)&D.sede.notna()).values
D['m']=memoria(D,D.z.values,D.sede.astype(str).values,us)
# nº de partidos previos con olvido, para mirar la extrapolación
D['peso']=np.nan; dn=(D.dia-pd.Timestamp('2000-01-01')).dt.days.values; cl=D.sede.astype(str).values
for _,ix in pd.Series(np.arange(len(D)))[us].groupby(cl[us]):
    ix=ix.values; d=dn[ix]
    for i,a in enumerate(ix): e=d[i]-d[:i]; D.iat[a,D.columns.get_loc('peso')]=(.5**(e[e>0]/730.)).sum()
N=D[us].copy(); N.to_pickle(S+'neutral.pkl'); P=N[N.m<=-3.19]; c=P.f==2
print('réplica',r(P.u,P.dia),'| antigua',r(P.u[~c]),'| reciente',r(P.u[c],P.dia[c]))
