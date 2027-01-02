import subprocess,gzip,json,collections
import pandas as pd
R='/home/user/betpro-ai';B='origin/mercados-registro'
dias=[x for x in subprocess.run(['git','-C',R,'ls-tree','--name-only',B,'fotos/'],capture_output=True,text=True).stdout.split()]
C=collections.defaultdict(lambda:[0,0])
for p in dias:
    for l in gzip.decompress(subprocess.run(['git','-C',R,'show',f'{B}:{p}'],capture_output=True).stdout).decode().split('\n'):
        if l.strip():
            x=json.loads(l);a=C[x['t']];a[0]+=1;a[1]+=len(x['merc'])
f=pd.DataFrame([(k,*v) for k,v in C.items()],columns=['t','ne','nm']);f['t']=pd.to_datetime(f.t);f=f.sort_values('t')
f['gap']=f.t.diff().shift(-1).dt.total_seconds()/60
f['est']=(2+f['ne']/50+f['ne']/10*1.5+f.nm/40*2+f.nm/40*.6)/60*1.15
f.to_parquet('/home/user/ag_datos/ola5/rapidos/datos/_fotos.parquet')
print(f.describe().round(1).to_string()); g=f[(f.gap>10.6)&(f.gap<45)]; print(len(g)); print(g[['ne','nm','gap','est']].sort_values('nm').iloc[::max(1,len(g)//25)].round(1).to_string())
