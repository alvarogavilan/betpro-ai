"""A2, VUELO y CALOR en 2022-23 (nuevo) y 2021, 24, 25 con apertura de Bet365. Tiempo: GFS de la víspera."""
import json,numpy as np,pandas as pd
D='/home/user/ag_datos/'; P=pd.read_pickle(D+'verano/mlb_ap.pkl.todos').reset_index(drop=True); P=P[(P.tipo=='R')&P.ab.fillna(False).astype(bool)&(P.sched_ent!=7)&P.v_azimut.notna()&P.runs.notna()&P.temp.between(2021,2026)].copy()
W={**json.load(open(D+'trara/mlb_n.json')),**json.load(open('../gfs_2223.json'))}; f=lambda k:(lambda v:[v[0]*1.8+32,v[1],v[2]])(W.get(k,[np.nan]*3)); P[['Tp','u','v']]=[f(k) for k in P.pk.astype(str)]
def raro(G,c):
    s=G.groupby(['venue','mes','temp'])[c].agg(['sum','count']); m=s.groupby(['venue','mes']).sum(); k=pd.MultiIndex.from_frame(G[['venue','mes']]); k2=pd.MultiIndex.from_frame(G[['venue','mes','temp']]); a=m.reindex(k).values-s.reindex(k2).values; return G[c]-np.where(a[:,1]>=15,a[:,0]/np.maximum(a[:,1],1),np.nan)
P['mes']=pd.to_datetime(P.fecha).dt.month
a=np.radians(P.v_azimut.astype(float)); P['fu']=P.u*np.sin(a)+P.v*np.cos(a); P['dw'],P['dt']=raro(P,'fu'),raro(P,'Tp'); P['I']=3*P.dw+.33*P.dt; P['C']=-0.04668+.00156*P.fu+.01414*P['dt']
print('con tiempo',P.groupby('temp').I.count().to_dict(),'corr fu/oficial',P.groupby('temp')[['fu','of_out']].apply(lambda g:round(g.fu.corr(g.of_out),2)).to_dict())
p=pd.read_pickle('../sbr_mlb/prin.pkl').set_index('pk'); M=P[['pk','temp','fecha','venue','runs','dw','dt','I','C','ap','qo','qu']].rename(columns={'ap':'eap','qo':'eqo','qu':'equ'}); M=M.join(p[['ap','ao','au','ci','co','cu']],on='pk'); M['d']=M.fecha.astype(str); M.to_pickle('../m1_tiempo.pkl')
def r(d,mas,l='ap',q=None,e=0):
    q=q or ('ao' if mas else 'au'); L=d[l]+(e if mas else -e); u=(d.runs-L)*(1 if mas else -1); u=pd.Series(np.where(u>0,d[q].fillna(1.89)-1,np.where(u<0,-1.,0)),d.index)[L.between(5,16)]
    if len(u)<10: return f'n {len(u)}'
    m=u.mean(); z=m*len(u)/np.sqrt((((u-m).groupby(d.d).sum())**2).sum()); return f'n {len(u):4d} ROI {100*m:+5.1f}% z {z:+.2f}'
R={'A2 frío+contra → Menos':((M.dw<=-3)&(M['dt']<=-3)&(M.I<=-29.7),0),'VUELO → Más':(M.I>=29.7,1),'CALOR → Más':(M.C>=.1522,1)}
N=M.temp.isin([2022,2023]); print('2022-23 todos Menos',r(M[N],0),'| Más',r(M[N],1))
for n,(k,mas) in R.items():
    s=M[k&N]; print('\n###',n,'| EXAMEN 2022-23',r(s,mas),{t:r(s[s.temp==t],mas) for t in(2022,2023)},'\n  media peor',r(s,mas,e=.5),'| cierre',r(s,mas,'ci','co' if mas else 'cu'),'| mov',round((s.ci-s.ap).mean(),2))
    for t in(2021,2024,2025): q=M[k&(M.temp==t)&M.ap.notna()]; print('  ',t,'Bet365',r(q,mas),'cierre',r(q,mas,'ci','co' if mas else 'cu'),'| ESPN mismos partidos',r(q,mas,'eap','eqo' if mas else 'equ'))
    q=M[k&M.ap.notna()]; print('   5 temporadas Bet365',r(q,mas),'media peor',r(q,mas,e=.5),'| 2026 ESPN(DK)',r(M[k&(M.temp==2026)],mas,'eap','eqo' if mas else 'equ'))
