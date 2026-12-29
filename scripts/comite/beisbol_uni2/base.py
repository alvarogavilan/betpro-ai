"""Tabla común de los partidos de béisbol universitario. Corrige dos errores de ESPN: (a) en 2026 casi todas las sedes salen del nombre del equipo
y se situaron mal; se usa la sede del local en 2024-25 y el tiempo solo vale si se pidió a < 50 km; (b) el ganador viene con local y visitante cambiados."""
import gzip,json,collections,numpy as np,pandas as pd
def km(a,b):
    x=np.radians([a[0],a[1],b[0],b[1]]); return 12742*np.arcsin(np.sqrt(np.sin((x[2]-x[0])/2)**2+np.cos(x[0])*np.cos(x[2])*np.sin((x[3]-x[1])/2)**2))
dec=lambda m:1+m/100 if m and m>0 else 1+100/abs(m) if m else np.nan
def tot(o,k):
    t=(o.get(k) or {}).get('total') or {}
    try: v=float(t.get('american') or t.get('alternateDisplayValue')); return v if 5<=v<=30 else np.nan
    except (TypeError,ValueError): return np.nan
def tabla(d,a3=False):
    G=[json.loads(l) for y in range(2023,2027 if a3 else 2026) for l in gzip.open(f'{d}/beisuni__{y}.jsonl.gz','rt')]
    # casa real de cada equipo: la sede con dirección (ciudad + estado) más usada como local
    S=collections.defaultdict(collections.Counter)
    for y in range(2023,2027):
        for l in gzip.open(f'{d}/beisuni__{y}.jsonl.gz','rt'):
            g=json.loads(l); ad=(g['sede'] or {}).get('address') or {}
            if g.get('geo') and ad.get('state') and g['d'][5:]<'05-18': S[g['eq']['home']['id']][tuple(g['geo'])]+=1
    casa={k:v.most_common(1)[0][0] for k,v in S.items()}; R=[]
    for g in G:
        od=[o for o in g['od'] if 'live' not in o['c'].lower() and 5<=(o['to'] or 0)<=30]
        if not od: continue
        T=np.median([o['to'] for o in od]); o=min(od,key=lambda x:abs(x['to']-T)); h,a=g['eq']['home'],g['eq']['away']
        try: ph,pa=float(h['pts']),float(a['pts'])
        except (TypeError,ValueError): continue
        ad=(g['sede'] or {}).get('address') or {}; ok=bool(ad.get('state')) and bool(g.get('geo')); real=tuple(g['geo']) if ok else (None if g.get('neu') and g['d'][5:]>='05-18' else casa.get(h['id']))
        val=ok or bool(real and g.get('geo') and km(real,g['geo'])<50); w=g.get('prev') or {} if val else {}; v=lambda k:np.mean([x for x in w.get(k) or [] if x is not None] or [np.nan])
        ml=[(dec(x['ma']),dec(x['mh'])) for x in od if x.get('mh') and x.get('ma')]  # cambiados: 'ma' es la del local
        R.append(dict(id=g['id'],y=int(g['d'][:4]),d=g['d'],t=pd.Timestamp(g['t']),hid=h['id'],aid=a['id'],hn=h['nom'],an=a['nom'],ph=ph,pa=pa,pts=ph+pa,per=g.get('per'),neu=g.get('neu'),casa=o['c'],to=o['to'],
          cu=dec(o.get('qu')),co=dec(o.get('qo')),tmax=max(x['to'] for x in od),tmin=min(x['to'] for x in od),ncas=len(od),op=tot(o,'op'),cl=tot(o,'cl'),sp=o.get('sp'),qh=ml[0][0] if ml else np.nan,qa=ml[0][1] if ml else np.nan,
          lat=real[0] if real else np.nan,lon=real[1] if real else np.nan,alt=(real[2] if real and len(real)>2 else np.nan),geo_ok=val,alat=(casa.get(a['id']) or [np.nan])[0],
          T=v('temperature_2m'),HR=v('relative_humidity_2m'),ll=v('precipitation'),w=v('wind_speed_10m'),dw=float(((w.get('wind_direction_10m') or [np.nan])[0]) if (w.get('wind_direction_10m') or [None])[0] is not None else np.nan)))
    D=pd.DataFrame(R).drop_duplicates('id').sort_values('t').reset_index(drop=True); D['f']=np.where(D.y<=2024,1,np.where(D.y==2025,2,3)); z=D.pts-D.to
    q=lambda c:c.where(c.between(1.6,2.3),1.87); D['uM']=np.where(z<0,q(D.cu)-1,np.where(z>0,-1,0)); D['uO']=np.where(z>0,q(D.co)-1,np.where(z<0,-1,0))
    marg=1/D.qh+1/D.qa; ok=marg.between(1.0,1.18)&(D.ph!=D.pa); D['uH']=np.where(D.ph>D.pa,D.qh-1,-1.); D['uA']=np.where(D.pa>D.ph,D.qa-1,-1.); D.loc[~ok,['uH','uA']]=np.nan; D['phome']=np.where(ok,1/D.qh/marg,np.nan)
    D['fuera']=D.w*np.cos(np.radians(D.dw+180-50)); utc=D.lon.div(15).round()+((D.d.str[5:]>='03-10').astype(int)); D['h']=(D.t.dt.hour+D.t.dt.minute/60+utc)%24
    p=101325*(1-2.25577e-5*D.alt.fillna(0))**5.25588; es=610.94*np.exp(17.625*D['T']/(D['T']+243.04)); e=es*D.HR/100; D['rho']=(p-e)/(287.05*(D['T']+273.15))+e/(461.5*(D['T']+273.15))
    D['dl']=(D.t+pd.to_timedelta(utc.fillna(-5),unit='h')).dt.tz_localize(None).dt.normalize(); D['dow']=D.dl.dt.dayofweek
    par=[tuple(sorted(x)) for x in zip(D.hid,D.aid)]; D['par']=['-'.join(x) for x in par]; D['doble']=D.groupby(['par','dl']).id.transform('size')>=2; D['serie']=1; last={}
    for i,(k,dd) in enumerate(zip(D.par,D.dl)):
        c=last.get(k); n=c[1]+1 if c and (dd-c[0]).days<=2 else 1; last[k]=(dd,n); D.at[i,'serie']=n
    prev={}; pr=[]  # carreras de los dos equipos en su partido de ayer (solo días anteriores)
    for dd,g in D.groupby('dl',sort=True):
        for i in g.index: pr.append((i,np.nanmean([prev[k][1] for k in (D.hid[i],D.aid[i]) if k in prev and (dd-prev[k][0]).days==1] or [np.nan])))
        for i in g.index:
            for k in (D.hid[i],D.aid[i]): prev[k]=(dd,D.pts[i])
    D['ayer']=pd.Series(dict(pr)); return D
inf=lambda u:(lambda u:f'n {len(u):4d} {100*(u>0).sum()/max(1,(u!=0).sum()):.1f}% ROI {100*u.mean():+.1f}% z {u.mean()/(u.std()/len(u)**.5):+.2f}' if len(u)>9 else f'n {len(u)}')(u.dropna())
