import gzip,json,glob,re,pandas as pd
ST='Out|Questionable|Doubtful|Probable|Available|Not With Team|NOT YET SUBMITTED'
rows=[];cab=[]
# jugador con nombre "Apellido, Nombre" y estado en la misma linea
rx=re.compile(r'([^\s,][^,]*?),\s+(.+?)\s{2,}(Out|Questionable|Doubtful|Probable|Available)\b')
for f in sorted(glob.glob('les/lesiones_*.jsonl.gz')):
    for l in gzip.open(f,'rt'):
        r=json.loads(l); m=re.search(r'Injury Report:\s*(\d\d)/(\d\d)/(\d\d)\s+(\d\d):(\d\d)\s*(AM|PM)',r['t'])
        if not m: continue
        mo,d,y,hh,mi,ap=m.groups(); ts=pd.Timestamp(f'20{y}-{mo}-{d} {int(hh)%12+(12 if ap=="PM" else 0):02d}:{mi}',tz='America/New_York')
        fg=None; cab.append((r['d'],r['h'],r['m'],ts,r['modo']))
        for L in r['t'].split('\n'):
            q=re.search(r'(\d\d/\d\d/\d{4})',L)
            if q and 'Injury Report' not in L: fg=q[1]
            x=re.search(rx,'  '+L.strip())
            if x:
                ap_=re.split(r'\s{2,}',x[1])[-1]
                rows.append((ts,fg,ap_.strip(),x[2].strip(),x[3]))
R=pd.DataFrame(rows,columns='ts fg ape nom est'.split()); C=pd.DataFrame(cab,columns='d h m ts modo'.split())
R.to_parquet('les.parquet'); C.to_parquet('lesc.parquet')
C['dif']=(C.ts-pd.to_datetime(C.d).dt.tz_localize('America/New_York')).dt.total_seconds()/60-C.h*60-C.m
print(len(R),len(C)); print(C.groupby('modo').agg(n=('d','size'),a=('d','min'),b=('d','max'),dias=('d','nunique'))); print(C.groupby('modo').dif.value_counts().head(8)); print(R.est.value_counts()); print(R.fg.isna().mean()); print(R.sample(8,random_state=1).to_string())
