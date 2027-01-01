"""Lacrosse universitario 2024-26, sin dinero: ¿el viento y el frío raros (GFS de la víspera) bajan los goles y ayudan al débil? Devuelve la tabla para la regla L1."""
import pandas as pd,numpy as np,gzip,json,os,sys
D='/home/user/ag_datos/ola3_poco_vigilado/'
def espn(l):
    L=[]
    try:
        for x in gzip.open(D+'pocovig__espn.jsonl.gz','rt'):
            d=json.loads(x)
            if d['l']==l: L.append(d)
    except EOFError: pass
    d=pd.DataFrame(L); d=d[d.est=='STATUS_FINAL'].copy(); d['t']=pd.to_datetime(d.t,utc=True); d['d']=(d.t-pd.Timedelta(hours=8)).dt.strftime('%Y-%m-%d'); d['y']=d.t.dt.year
    d['gh']=pd.to_numeric(d.gh); d['ga']=pd.to_numeric(d.ga); return d
def tiempo():
    d=espn('mens-college-lacrosse'); z=np.load(D+'lax_gfs.npz'); F=pd.to_datetime(z['F']); K={k:i for i,k in enumerate(z['K'])}; I={f:i for i,f in enumerate(z['F'])}; T=z['R'][:,0]; V=np.hypot(z['R'][:,1],z['R'][:,2]); doy=F.dayofyear.values; yr=F.year.values
    o=[]
    for r in d.itertuples():
        k,i=K.get(r.h),I.get(r.d)
        if k is None or i is None or r.neu: o.append((np.nan,)*4); continue
        m=(np.abs(doy-doy[i])<=15)&(yr!=yr[i]); o.append((T[i,k],V[i,k],T[i,k]-T[m,k].mean(),V[i,k]-V[m,k].mean()))
    d[['T','V','Tr','Vr']]=o
    # lo esperado: media de goles a favor y en contra de los dos equipos en la temporada, sin este partido
    a=pd.concat([pd.DataFrame(dict(y=d.y,e=d.h,f=d.gh,c=d.ga,id=d.id)),pd.DataFrame(dict(y=d.y,e=d.a,f=d.ga,c=d.gh,id=d.id))]); g=a.groupby(['y','e']); n=g.f.transform('count'); 
    for q in 'fc': a[q+'m']=np.where(n>=6,(g[q].transform('sum')-a[q])/(n-1),np.nan)
    lg=a.groupby('y').f.mean(); h=a.iloc[:len(d)]; v=a.iloc[len(d):]
    d['et']=(h.fm.values+h.cm.values+v.fm.values+v.cm.values)-2*d.y.map(lg).values; d['ed']=(h.fm.values-h.cm.values)-(v.fm.values-v.cm.values); d['tot']=d.gh+d.ga; d['dif']=d.gh-d.ga; return d
if __name__=='__main__':
    d=tiempo(); x=d[d.et.notna()&d.Vr.notna()].copy(); x['r']=x.tot-x.et; x['r']-=x.groupby('y').r.transform('mean'); print('partidos',len(x),'goles',x.tot.mean().round(2),'sd',x.tot.std().round(2))
    s=lambda m,t:print(f'{t:34s} n {m.sum():4d} goles frente a lo esperado {x.r[m].mean():+.2f} z {x.r[m].mean()/(x.r[m].std()/m.sum()**.5):+.1f} | gana el mejor {((np.sign(x.dif)==np.sign(x.ed))[m&(x.ed.abs()>1)]).mean():.3f}')
    for a,b in((-99,-3),(-3,3),(3,6),(6,99)): s((x.Vr>a)&(x.Vr<=b),f'viento raro {a}..{b} mph')
    for a,b in((-99,-6),(-6,-3),(-3,3),(3,6),(6,99)): s((x.Tr>a)&(x.Tr<=b),f'temperatura rara {a}..{b} °C')
    for a,b in((0,8),(8,12),(12,16),(16,99)): s((x.V>a)&(x.V<=b),f'viento {a}..{b} mph')
    for a,b in((-30,2),(2,8),(8,15),(15,22),(22,50)): s((x['T']>a)&(x['T']<=b),f'temperatura {a}..{b} °C')
    s((x.Vr>=6)|(x.Tr<=-6),'L1 mal tiempo raro'); s(~((x.Vr>=6)|(x.Tr<=-6)),'resto')
    X=np.c_[x.Vr,x.Tr,np.ones(len(x))]; be=np.linalg.lstsq(X,x.r,rcond=None)[0]; e=x.r-X@be; se=np.sqrt(np.diag(np.linalg.inv(X.T@X))*e.var()); print('goles por mph raro %.3f (z %.1f), por °C raro %.3f (z %.1f)'%(be[0],be[0]/se[0],be[1],be[1]/se[1]))
