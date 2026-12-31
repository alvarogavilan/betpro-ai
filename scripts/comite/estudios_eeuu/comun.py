import numpy as np,pandas as pd,sys
AD='/home/user/ag_datos/'; OU=AD+'ola3_estudios_eeuu/'
def pago(x,q): return np.where(np.isnan(x)|np.isnan(q),np.nan,np.where(x>0,q-1,np.where(x<0,-1.,0.)))
def inf(u,d=None):
    """n, acierto, ROI, z por partido, z agrupado por día"""
    u=u.dropna(); n=len(u)
    if n<3 or u.std()==0: return n,np.nan,np.nan,0.,0.
    z=u.mean()/(u.std()/n**.5); zd=np.nan
    if d is not None:
        e=(u-u.mean()).groupby(d.reindex(u.index)).sum(); zd=u.mean()*n/((e**2).sum()**.5) if len(e)>2 else 0.
    return n,100*(u>0).sum()/max(1,(u!=0).sum()),100*u.mean(),z,zd
tx=lambda r:f'n {r[0]:4d} {r[1]:5.1f}% {r[2]:+6.1f}% z {r[3]:+.2f}/{r[4]:+.2f}'
NV=[0,[]]
def regla(nom,m,u,D,fase,ano,abre=False):
    """m máscara; u ganancia por unidad; D día; fase 1/2/3. El ciego solo se enseña si pasa."""
    NV[0]+=1; m=m.fillna(False).astype(bool); a,b=[inf(u[m&(fase==i)],D) for i in(1,2)]
    ok=a[2]>0 and b[2]>0 and a[3]>1 and b[3]>1
    print(f'{nom:46s}| {tx(a)} | {tx(b)}'+(' | PASA' if ok else ''))
    if ok or abre:
        c=m&(fase==3); NV[1].append(nom); print('    CIEGO',tx(inf(u[c],D)),' '.join(f'{y}:{100*z.mean():+.0f}({len(z)})' for y,z in u[m&u.notna()].groupby(ano)))
    return ok
def km(a,b,c,d):
    a,b,c,d=map(np.radians,(a,b,c,d)); h=np.sin((c-a)/2)**2+np.cos(a)*np.cos(c)*np.sin((d-b)/2)**2; return 12742*np.arcsin(np.sqrt(h))
class Clima:
    """temperatura normal en (lat,lon,día del año,hora local) con los campos universitarios cercanos"""
    def __init__(s,x): s.la,s.lo,s.al,s.di,s.h,s.t,s.y=[x[c].values.astype(float) for c in('lat','lon','alt','doy','hl_','tc','temp')]; s.b=np.linalg.lstsq(s.X(s.la,s.lo,s.al,s.di,s.h),s.t,rcond=None)[0]
    def X(s,la,lo,al,di,h):   # reserva: armónico anual que depende de latitud, longitud y altura
        a=2*np.pi*di/365.25; e=np.c_[np.ones(len(la)),(la-37)/5,(lo+90)/10,((lo+90)/10)**2]; t=np.c_[np.ones(len(la)),np.cos(a),np.sin(a)]; return np.c_[(e[:,:,None]*t[:,None,:]).reshape(len(la),-1),al/1000,np.cos((h-15)/12*np.pi)]
    def __call__(s,la,lo,al,di,h,y):
        o=np.full(len(la),np.nan)
        for i in range(len(la)):
            if not np.isfinite(la[i]+lo[i]+di[i]+h[i]): continue
            k=np.where((abs(s.la-la[i])<2.5)&(abs(s.lo-lo[i])<3.5))[0]
            dd=(s.di[k]-di[i]+182)%365-182; w=np.exp(-(km(la[i],lo[i],s.la[k],s.lo[k])/80)**2-(dd/12)**2-((s.h[k]-h[i])/3)**2)*(s.y[k]!=y[i])
            if w.sum()>4: a=al[i] if np.isfinite(al[i]) else np.average(s.al[k],weights=w); o[i]=((s.t[k]-.0065*(a-s.al[k]))*w).sum()/w.sum()
        r=s.X(la.astype(float),lo.astype(float),np.nan_to_num(al),di.astype(float),h.astype(float))@s.b; return np.where(np.isfinite(o),o,r)
def cfb():
    c=pd.read_pickle(AD+'cfb/base.pkl').reset_index(drop=True); c=c[c.ph.notna()]
    tz=c.tz.where(c.tz.notna(),'America/Chicago'); loc=[t.tz_convert(z) for t,z in zip(c.t,tz)]
    c['doy']=[l.dayofyear for l in loc]; c['hl_']=[l.hour+l.minute/60 for l in loc]; c['D']=(c.t-pd.Timedelta(hours=9)).dt.date.astype(str); c['tt']=c.tz.notna()
    c['q1o']=np.where(c.dqo.between(1.7,2.2),c.dqo,1.909); c['q1u']=np.where(c.dqu.between(1.7,2.2),c.dqu,1.909); c['q1h']=np.where(c.dqh.between(1.7,2.2),c.dqh,1.909); c['q1a']=np.where(c.dqa.between(1.7,2.2),c.dqa,1.909)
    T=c.dtot.where(c.dtot.notna(),c.tot); H=c.dhl.where(c.dhl.notna(),c.hl); c['T'],c['H']=T,H; m=c.ph-c.pa
    c['uM'],c['uO'],c['uL'],c['uV']=pago((T-c.pts).values,c.q1u.values),pago((c.pts-T).values,c.q1o.values),pago((m+H).values,c.q1h.values),pago((-m-H).values,c.q1a.values)
    c['f']=np.where(c.temp<=2014,1,np.where(c.temp<=2019,2,3))
    F='1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 37 44 45 46 47 52 53 54 55 72 73 74 75 76 150 151 152 165 166 167 168 169 170'.split()
    c['fh'],c['fa']=c.hconf.isin(F),c.aconf.isin(F); hh=c[~c.neu&c.lat.notna()].groupby(['a' if 0 else 'h','temp'])[['lat','lon','alt']].median()
    for k in('lat','lon','alt'):
        d=hh[k].to_dict(); d2=hh[k].groupby('h').median().to_dict(); c['v_'+k]=[d.get((a,y),d2.get(a,np.nan)) for a,y in zip(c.a,c.temp)]
    return c
