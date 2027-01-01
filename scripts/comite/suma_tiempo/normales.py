"""Añade a beisbol-uni-viento.json la temperatura normal (°C, GFS de la víspera 2021-26, ±12 días) de cada campo a las 19 y 23 UTC (posiciones 6 y 7) y comprueba la regla del motor contra el examen."""
import json,glob,numpy as np,pandas as pd,sys
P='/home/user/betpro-ai/'; D='/home/user/ag_datos/'; F=P+'radar-betfair/src/beisbol-uni-viento.json'; d=json.load(open(F))
Z=[np.load(f) for f in sorted(glob.glob(D+'vuni/n_*.npz'))]; R=np.concatenate([z['R'] for z in Z]); da,h=(np.concatenate([z[k] for z in Z]) for k in('dia','h')); la,lo=Z[0]['lat'].astype(float),Z[0]['lon'].astype(float); M={H:np.array([np.nanmean(R[(abs(da-q)<=12)&(h==H)],axis=0) for q in range(40,184)]) for H in(19,23)}
for k,v in d.items():
    i=int(np.argmin(np.hypot((la-v[1])*110.5,(lo-v[2])*90))); km=np.hypot((la[i]-v[1])*110.5,(lo[i]-v[2])*90); assert km<8,(k,v[0],km); d[k]=v[:6]+[[round(float(x),1) for x in M[H][:,0,i]] for H in(19,23)]
json.dump(d,open(F,'w'),ensure_ascii=False,separators=(',',':')); print(len(d),'campos con temperatura normal')
sys.argv=['x']; exec(open(P+'scripts/comite/suma_tiempo/suma.py').read().split("print('partidos'")[0]); G=json.load(open(D+'trara/gfs.json')); T=T.reset_index(drop=True); c=T.dt/1.8; S=T.dv/10+c/7.8; act=(T.dv<=-10)|(c<=-7.8); dv2=[];c2=[]
for q in T.itertuples():
    v=d.get(str(q.hid)); g_=G.get(q.id)
    if not v or g_ is None: dv2.append(np.nan); c2.append(np.nan); continue
    H=q.t.hour+24*(q.t.hour<9.5); i=(q.t-pd.Timedelta(hours=8)).dayofyear-40; j=0 if H<21 else 1; r_=np.radians(v[3])
    if not 0<=i<144: dv2.append(np.nan); c2.append(np.nan); continue
    dv2.append(g_[1]*np.sin(r_)+g_[2]*np.cos(r_)-v[4+j][i]); c2.append(g_[0]-v[6+j][i])
a,b=np.array(dv2),np.array(c2); ok=~np.isnan(a); s2=a/10+b/7.8; motor=(s2<=-1)&(a>-10)&(b>-7.8); ex=(S<=-1)&~act
print('partidos en campos del motor',ok.sum(),'| examen',(ex&ok).sum(),'motor',motor.sum(),'coinciden',(ex&motor).sum(),'| ROI motor',r(T[motor])); z=(s2<=-1)&(a>-10)&(b<=-7.8); print('frío ≤ −7,8 (normalmente ya avisa el frío raro)',r(T[z])); print('todo lo activo con viento+suma',r(T[(a<=-10)|(s2<=-1)]),{int(y):r(v) for y,v in T[(a<=-10)|(s2<=-1)].groupby('y')}); print('motor por mes y año',T[motor].groupby([pd.to_datetime(T.dia[motor]).dt.month,'y']).size().unstack(fill_value=0).to_dict('index'))
