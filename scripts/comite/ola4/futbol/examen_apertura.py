"""Regla CONGELADA en papel: total de goles a la apertura. Uso: examen_apertura.py congela | examen_apertura.py 2027-01-01
Necesita base.pkl y los ficheros en bruto de ESPN puestos al día (apert.py, v_cd.py -> e2.pkl, ap.pkl)."""
import sys,json;sys.path.insert(0,'/home/user/ag_datos/ola4/futbol')
from comun import *
from v_ap2 import arma,fuerzas,ev_t
C=['dl','ds','lam0','S0','ml','uhg','uag'];J=O+'congelado_apertura.json'
z=arma();z['ps'],z['pl'],u,_=fuerzas(z,.22,1.);z['uhg'],z['uag']=u[:,1],u[:,3]
if sys.argv[1]=='congela':
    t=(z.f>='2023-10-01')&(z.f<'2025-01-01');m=z[t].groupby('div').lam0.mean().to_dict();g=z[t].groupby('div')[['lam0','S0']].mean().lam0.mean()
else:j=json.load(open(J));m,g=j['media_liga'],j['media_resto']
z['ml']=z['div'].map(m).fillna(g);z['dl'],z['ds']=z.pl-z.lam0,z.ps-z.S0;X=z[C].astype(float);B=np.c_[np.ones(len(z)),X.fillna(0)];ok=X.notna().all(axis=1)
if sys.argv[1]=='congela':
    y=(z.lam-z.lam0).clip(-1,1);k=(t&y.notna()&ok).values;w,*_=np.linalg.lstsq(B[k],y[k].values,rcond=None)
    json.dump(dict(regla='fútbol mundial, total de goles a la APERTURA: apostar al lado con ganancia prevista >= 0,02 a la cuota de apertura',coef=dict(zip(['cte']+C,w.tolist())),velocidad=.22,media_liga=m,media_resto=g,examen='desde 1/01/2027; se mira el 1/10/2027 y el 31/12/2027; aprueba con n >= 100, ROI >= 3 %, z por día >= 2 y ganancia contra el cierre > 0'),open(J,'w'),ensure_ascii=False,indent=1);d0='2026-01-01'
else:w=np.array(list(j['coef'].values()));d0=sys.argv[1]
p=pd.Series(B@w,index=z.index).where(ok);eo,eu=ev_t(z.to0.values,(z.lam0+p).values,z.qo0.values,z.qu0.values);co,cu=ev_t(z.to0.values,z.lam.values,z.qo0.values,z.qu0.values)
k=(z.f>=d0).values;r=pd.concat([pd.DataFrame({'f':z.f,'r':z[a],'cl':c})[k&(e>=.02)] for a,e,c in(('aO',eo,co),('aU',eu,cu))])
if len(r)>1:print('n, ROI, z:',est(r.f,r.r),'| contra el cierre',est(r.f[r.cl.notna()],r.cl[r.cl.notna()]))
