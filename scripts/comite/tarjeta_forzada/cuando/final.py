"""Modelo final: ajuste en 2012-22, nivel (constante) puesto con 2019-22. Escribe modelo.json. No toca CIEGO."""
import sys,json,numpy as np,pandas as pd; sys.path.insert(0,'.')
from comun import *; from conv import *
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
J,C=carga(); J=J[J.season<=2022]; go,ta,ca=(pd.read_pickle(D+f+'.pkl') for f in('goles','tarjetas','cambios')); N=MOD['M8 M5+jornada 13-25']; S={'base':{},'conveniencia':{}}
for m in [0]+MS:
    if m==0: F=J[J.tit==1].copy(); F['ok']=F.y; F['gd']=0; c=PRE
    else: F=foto(J,m,go,ta,ca); c=PRE+VIV
    sc=StandardScaler().fit(F[c]); M=LogisticRegression(max_iter=500).fit(sc.transform(F[c]),F.ok); w=M.coef_[0]/sc.scale_; b=M.intercept_[0]-(w*sc.mean_).sum(); x=F[c].values.astype(float)@w; r=(F.season>=2019).values
    for _ in range(20): p=sg(b+x[r]); b+=(F.ok.values[r]-p).sum()/(p*(1-p)).sum()
    S['base'][m]=dict(cte=round(float(b),5),**{k:round(float(v),5) for k,v in zip(c,w)}); k=(F.valida&(F.una==1)).values; R=pd.DataFrame(rasgos(F[k]))[N]; v=newton(R.values,F.ok.values[k],(b+x)[k]); S['conveniencia'][m]={a:round(float(q),4) for a,q in zip(N,v)}
    print(m,S['conveniencia'][m])
json.dump(S,open('modelo_congelado_M8.json','w'),ensure_ascii=False,indent=1)
