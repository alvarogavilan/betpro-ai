import numpy as np,pandas as pd
D='/home/user/ag_datos/'
def liq(m,q):
    """ganancia con margen m (ya sumada la línea) y cuota q; cuartos partidos en dos medias"""
    m=np.asarray(m,float); q=np.asarray(q,float); g=lambda x:np.where(x>0,q-1,np.where(x<0,-1.,0.))
    c=np.isclose(np.abs(m*4)%2,1); r=np.where(c,(g(m+.25)+g(m-.25))/2,g(m)); return np.where(np.isnan(m)|np.isnan(q),np.nan,r)
def est(r,d):
    r=pd.Series(np.asarray(r,float)); d=pd.Series(np.asarray(d)); k=r.notna(); r,d=r[k],d[k]; n=len(r)
    if n<3: return n,np.nan,np.nan
    g=(r-0).groupby(d).sum(); return n,r.mean(),g.sum()/np.sqrt((g**2).sum())
def prueba(nom,X,ep,abrir=False):
    """X: tabla con r (ganancia), d (día), t (época 0,1,2)"""
    o=[];ok=True
    for e,nm in((0,'ENTRENO'),(1,'ELEGIR')):
        x=X[X.ep==e]; n,m,z=est(x.r,x.d); o.append(f'{nm} n {n} {m:+.1%} z {z:+.2f}'); ok&=bool(m>0 and z>=1)
    nc=int(X[X.ep==2].r.notna().sum())
    if ok: x=X[X.ep==2]; n,m,z=est(x.r,x.d); o.append(f'** CIEGO n {n} {m:+.1%} z {z:+.2f}')
    else: o.append(f'no pasa (ciego sin abrir, n {nc})')
    print(f'{nom:<46}',' | '.join(o),flush=True); return ok
def epoca(y,a,b): return np.where(y<=a,0,np.where(y<=b,1,2))
def ocaso(t,lat,lon):
    """minutos entre t (UTC) y la puesta de sol de ese día local"""
    t=pd.DatetimeIndex(t).tz_convert('UTC'); lat=np.asarray(lat,float); lon=np.asarray(lon,float)
    loc=t+pd.to_timedelta(lon/15,unit='h'); J=loc.dayofyear.values; B=2*np.pi*(J-81)/364
    eot=9.87*np.sin(2*B)-7.53*np.cos(B)-1.5*np.sin(B); dec=np.radians(23.45*np.sin(2*np.pi*(284+J)/365)); la=np.radians(lat)
    H=np.degrees(np.arccos((np.cos(np.radians(90.833))-np.sin(la)*np.sin(dec))/(np.cos(la)*np.cos(dec))))
    s=720+4*H-eot; return s-(loc.hour.values*60+loc.minute.values)
