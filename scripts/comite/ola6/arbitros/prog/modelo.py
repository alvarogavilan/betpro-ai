# Predicciones de todas las variantes (sin ganancias). Lo importan fase1.py, ciego.py y tumbar.py
import json,numpy as np,pandas as pd
S='/home/user/ag_datos/ola6/arbitros/sal/'; c2=pd.Timestamp('2018-12-16'); c3=pd.Timestamp('2022-08-01')
E=['e_r_fta','e_r_fou']
def rasgos(D):
    D=D.copy(); D['abs_sp']=D.s; D['s18']=D.s.clip(upper=18)
    for suf,a,b in(('','r_fta_rec','r_fou_rec'),('7','r_fta7_rec','r_fou7_rec'),('L','r_fta_rec_L','r_fou_rec_L'),('C','r_fta_rec_C','r_fou_rec_C')):
        if a in D: D['x1'+suf]=D[a]*D.e_r_fta; D['x2'+suf]=D[b]*D.e_r_fou
    D['z']=D.pts-D.to; return D
T0=['r_fta_rec','r_fou_rec','r_fta_car','r_fou_car']; BASE=T0+E+['to','abs_sp','x1','x2']
FS={'M0':BASE,'M1':BASE,'M2':T0+E+['to','s18','x1','x2'],'M3':T0+E+['x1','x2'],'M4':['r_fta7_rec','r_fou7_rec','r_fta7_car','r_fou7_car']+E+['to','abs_sp','x17','x27'],
 'M5':['r_fta_jrec','r_fou_jrec','r_fta_orec','r_fou_orec','r_fta_jcar','r_fou_jcar','r_fta_ocar','r_fou_ocar']+E+['to','abs_sp','x1','x2'],
 'M6':['r_fta_rec_L','r_fou_rec_L','r_fta_car_L','r_fou_car_L']+E+['to','abs_sp','x1L','x2L'],'M7':['r_fta_rec_C','r_fou_rec_C','r_fta_car_C','r_fou_car_C']+E+['to','abs_sp','x1C','x2C'],'M8':BASE+['r_pts_rec','r_pts_car']}
def fit(a,F,z='z',l=200.,tope=45):
    X=a[F].values.astype(float); mu,sd=X.mean(0),X.std(0); X=(X-mu)/sd; y=a[z].clip(-tope,tope).values; b=np.linalg.solve(X.T@X+l*np.eye(len(F)),X.T@(y-y.mean())); return lambda q:y.mean()+((q[F].values.astype(float)-mu)/sd)@b
def predice(D,F,lim,z='z',tope=45):
    """validación cruzada por temporadas antes de dic-2018; ajuste único para lo de después"""
    p=np.full(len(D),np.nan); A=(D.fecha<c2).values; ok=A&(D.s<lim).values
    for t in D.temp[A].unique(): m=A&(D.temp==t).values; p[m]=fit(D[ok&(D.temp!=t).values],F,z,tope=tope)(D[m])
    p[~A]=fit(D[ok],F,z,tope=tope)(D[~A]); return p
def movil(p,fecha,w=6000,mn=300):
    f=pd.Series(fecha).values; _,ini=np.unique(f,return_index=True); pri=ini[np.searchsorted(f[ini],f)]; o=np.full(len(p),np.nan)
    for i in range(len(p)):
        v=p[max(0,pri[i]-w):pri[i]]
        if len(v)>=mn: o[i]=(v<p[i]).mean()
    return o
def carga():
    D=rasgos(pd.read_pickle(S+'masc.pkl')); P={m:predice(D,F,99 if m in('M0','M2') else 18) for m,F in FS.items()}; P['M9']=(P['M1']+P['M4']+P['M5']+P['M8'])/4; return D,P
