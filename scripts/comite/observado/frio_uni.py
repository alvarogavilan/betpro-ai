"""Ampliación. Uso: frio_uni.py lista <uni_x.pkl> <f.pkl> | mira <f.pkl> <obs_f.pkl>"""
import sys,os,numpy as np,pandas as pd
if sys.argv[1]=='lista':
    U=pd.read_pickle(sys.argv[2]); U=U[U.Tf.notna()&~U.neu.astype(bool)]; b=lambda a,c:U[a] if a in U else U[c]
    pd.DataFrame(dict(dep='uni',id=U.id,t=U.t,lat=U.lat,lon=U.lon,campo=U.hid.astype(str),az=0.,temp=U.y,mes=U.t.dt.month,pts=U.pts,cl=U.to,qo=U.co,qu=U.cu,ap=U.ap,aqo=U.qo_,aqu=U.qu_,mod='GFS',Tp=U.Tf*1.8+32,u=0.,v=0.,dw=np.nan,dt=U.x*1.8)).to_pickle(sys.argv[3]); print(len(U),(U.x<=-7.8).sum()); sys.exit()
sys.argv=sys.argv[:1]+sys.argv[2:]; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from examen import *; from types import SimpleNamespace
X=carga(); X=X[X.pts.notna()]; c=7.8*1.8; Z=X[(X.dt<=-c)&X.ap.notna()]; print('avisos',len(Z),'con observación',Z.ST.notna().sum()); M=pd.Series(False,X.index)
def dif(a,b):
    u=pd.concat([a,b]).dropna(); g=pd.Series(u.index.isin(a.index),u.index); ma,mb=u[g].mean(),u[~g].mean(); e=pd.Series(np.where(g,(u-ma)/g.sum(),-(u-mb)/(~g).sum()),u.index); return f'{(ma-mb)*100:+.1f} (z {(ma-mb)/np.sqrt((e.groupby(X.dia[u.index]).sum()**2).sum()):+.2f})'
for n,s in(('observado',Z.ST),('PLACEBO 24 h antes',Z.PT)):
    o=(-(Z.dt+s)/c).dropna()
    for L in('ap','cl'):
        u=liq(Z.loc[o.index],M[o.index],L); print(f'\n{n} · línea {"apertura" if L=="ap" else "última"}: todos {tx(u,Z.dia)}'); [print(f'   {k:11s} {tx(u[q],Z.dia)} {({int(y):tx(w,Z.dia) for y,w in u[q].groupby(Z.temp[u[q].index])}) if L=="ap" and k!="desmentido" else ""}') for k,q in(('confirmado',o>=1),('a medias',(o<1)&(o>=.5)),('desmentido',o<.5))]; print('   confirmado − resto',dif(u[o>=1],u[o<1]))
