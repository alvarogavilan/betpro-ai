import pandas as pd,numpy as np
D=pd.read_pickle('C.pkl'); D['tot']=D.h+D.a; D['mg']=D.h-D.a
ES={}
for d,x in D.groupby('dep'):
    f=x.drop_duplicates('id').dia.sort_values().values; c1,c2=f[int(len(f)*.4)],f[int(len(f)*.7)]; ES[d]=(c1,c2); D.loc[x.index,'ep']=np.where(x.dia<=c1,'1E',np.where(x.dia<=c2,'2L','3C'))
print('cortes',ES)
pg=lambda z,q:np.where(z>0,q-1,np.where(z<0,-1.,0.))
S=[]
def mete(k,mk,X,lado,u):
    z=D.loc[k,['dep','id','dia','ep','casa','g','y']].copy(); z['mk']=mk; z['X']=X; z['lado']=lado; z['u']=u[k.values] if hasattr(k,'values') else u[k]; S.append(z[z.u.notna()])
XT=dict(mlb=(.5,1),nhl=(.5,),nfl=(1,2),ncaaf=(1,2),uni=(1,))
for d,xs in XT.items():
    for X in xs:
        b=(D.dep==d)&D.Cto.notna()&D.to.notna()
        mete(b&(D.to<=D.Cto-X),'total',X,'Mas',pg(D.tot-D.to,D.qo)); mete(b&(D.to>=D.Cto+X),'total',X,'Menos',pg(D.to-D.tot,D.qu))
for d in('nfl','ncaaf'):
    for X in(1,2):
        b=(D.dep==d)&D.Csp.notna()&D.sp.notna()
        mete(b&(D.sp>=D.Csp+X),'handicap',X,'local',pg(D.mg+D.sp,D.sh)); mete(b&(D.sp<=D.Csp-X),'handicap',X,'visita',pg(-D.mg-D.sp,D.sa))
for d in('mlb','nhl','nfl','ncaaf'):
    for X in(.02,.05):
        b=(D.dep==d)&D.Cph.notna()&D.mh.notna()&(D.mg!=0)
        mete(b&(D.mh*D.Cph>=1+X),'ganador',X,'local',pg(D.mg,D.mh)); mete(b&(D.ma*(1-D.Cph)>=1+X),'ganador',X,'visita',pg(-D.mg,D.ma))
S=pd.concat(S,ignore_index=True); S.to_pickle('S.pkl')
LIC={'Bet365','BetfairSportsbook','Bet365 (otra hora)'}
def lic(c): return c in('Bet365','bet365','BetfairSportsbook') or 'William Hill' in c
def est(x):
    n=len(x)
    if n<2: return n,np.nan,np.nan
    m=x.u.mean(); s=(x.u-m).groupby(x.dia).sum(); return n,m,m*n/np.sqrt((s**2).sum()+1e-9)
O=[]
S['clave']=S.casa
def tabla(Z,nom):
    for k,x in Z.groupby(['dep','mk','X']):
        r=dict(dep=k[0],mk=k[1],X=k[2],casa=nom)
        for e in('1E','2L'): r['n'+e],r['r'+e],r['z'+e]=est(x[x.ep==e])
        O.append(r)
for c,Z in S.groupby('casa'): tabla(Z,c)
L=S[S.casa.map(lic)].drop_duplicates(['dep','mk','X','id','lado']); tabla(L,'*LICENCIA ESPAÑA'); 
# una apuesta por partido y lado: la casa más apartada (aquí, la primera)
tabla(S.drop_duplicates(['dep','mk','X','id','lado']),'*CUALQUIERA')
O=pd.DataFrame(O); O.to_pickle('O.pkl'); print('reglas',len(O),'| con n>=50 en las dos',((O.n1E>=50)&(O.n2L>=50)).sum())
pd.set_option('display.width',200); P=O[(O.n1E>=50)&(O.n2L>=50)]
print('\nCUALQUIERA / LICENCIA\n',O[O.casa.str.startswith('*')].round(3).to_string())
W=P[(P.z1E>=1)&(P.z2L>=1)]; print('\nPASAN A CIEGO',len(W),'esperadas por azar',round(.025*len(P),1),'\n',W.round(3).to_string()); W.to_pickle('W.pkl')
