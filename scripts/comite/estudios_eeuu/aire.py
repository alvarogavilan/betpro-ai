"""PM2,5 diaria (media 24 h) de AirNow por estación. Uso: aire.py <salida.pkl>. Solo fechas en que hay partidos (feb-ene)."""
import sys,time,urllib.request,pandas as pd,numpy as np
from concurrent.futures import ThreadPoolExecutor
B='https://s3-us-west-1.amazonaws.com//files.airnowtech.org/airnow/'
F=[d for d in pd.date_range('2013-01-01','2026-12-29') if d.month in(1,2,3,4,5,6,8,9,10,11,12)]
def una(d):
    r=d.strftime('%Y%m%d'); u=f'{B}{r[:4]}/{r}/daily_data.dat'
    for j in range(3):
        try:
            t=urllib.request.urlopen(u,timeout=60).read().decode('latin1'); break
        except urllib.error.HTTPError as e:
            if e.code==404: return None
            time.sleep(1+j)
        except Exception: time.sleep(1+j)
    else: return None
    o=[]
    for l in t.splitlines():
        c=l.split('|')
        if len(c)>5 and c[3]=='PM2.5-24hr':
            try: o.append((d,c[1],float(c[5])))
            except ValueError: pass
    return o
t0=time.time()
with ThreadPoolExecutor(12) as e: R=[x for r in e.map(una,F) if r for x in r]
x=pd.DataFrame(R,columns=['d','s','pm']); x['s']=x.s.astype('category'); x['pm']=x.pm.astype('f4'); x.to_pickle(sys.argv[1]); print(x.shape,x.groupby(x.d.dt.year).agg(n=('pm','size'),dias=('d','nunique'),est=('s','nunique'),med=('pm','median')).to_string(),round(time.time()-t0),'s')
