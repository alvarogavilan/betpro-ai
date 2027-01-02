import sys; sys.path.insert(0,'/home/user/ag_datos/ola5/rapidos/prog')
from base import *
COM=.02
def cargar():
    u=pd.read_parquet(D+'_ult.parquet')
    for c in u.select_dtypes('category'): u[c]=u[c].astype(str)
    # liquidación: lo que falta en un mercado con resultado es una selección que murió antes = perdida
    falta=~u.res.isin(['winner','loser','voided','reduced','halted','deadheat','live']); u['falta']=falta
    w=(u.res=='winner').groupby(u.mid).transform('max'); lo=(u.res=='loser').groupby(u.mid).transform('max'); ns=u.groupby('mid').cid.transform('count')
    liqev=u.res.isin(['winner','loser']).groupby(u.ev).transform('max')
    u.loc[falta&w,'y']=0.
    u.loc[falta&~w&lo&(ns==2),'y']=1.
    u.loc[falta&~w&(ns>3)&u.tipo.str.contains('at least|nytime|ouble|hat-trick'),'y']=0.
    u.loc[falta&(ns==1)&liqev,'y']=0.
    # lado
    fav=u.groupby('mid').back.transform('min'); nsel=u.groupby('mid').cid.transform('count'); u['nsel']=nsel
    s=u.cs
    u['rol']=np.where(s.isin(['over','under','yes','no','odd','even','draw','equal','no-goal','none']),s,np.where(nsel==1,'unico',np.where(nsel<=3,np.where(u.back==fav,'fav','nofav'),'resto')))
    return u
def z_ev(x,col='g',k='ev'):
    a=x.groupby(k)[col].mean(); n=len(a); return a.mean(),n,(a.mean()/(a.std(ddof=1)/n**.5) if n>2 and a.std()>0 else 0)
def z_dia(x,col='g'):
    a=x.groupby(['dia','ev'])[col].mean(); m=a.mean(); r=(a-m).groupby(level=0).sum(); n=len(a); k=len(r)
    se=((r**2).sum()*k/max(1,k-1))**.5/n; return m/se if se>0 else 0
def estad(x):
    o=[]
    for e in 'ELC':
        y=x[x.ep==e]
        o+=list(z_ev(y)) if len(y) else [np.nan,0,0]
    return o
