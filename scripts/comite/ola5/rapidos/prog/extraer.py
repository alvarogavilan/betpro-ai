# Extrae el registro de Smarkets a parquet (sin fútbol ni tenis de mesa), liquidado.
import subprocess,gzip,io,json,sys,re
import pandas as pd
R='/home/user/betpro-ai';B='origin/mercados-registro';O='/home/user/ag_datos/ola5/rapidos/datos/'
def gs(p): return gzip.decompress(subprocess.run(['git','-C',R,'show',f'{B}:{p}'],capture_output=True).stdout).decode()
res={}
ncorr=0
for l in gs('resultados.jsonl.gz').split('\n'):
    if l.strip():
        d=json.loads(l)
        for k,v in d['res'].items(): res[int(k)]=v
print('selecciones liquidadas',len(res)); print(pd.Series(list(res.values())).value_counts().to_dict())
dias=[x.split('/')[-1][:10] for x in subprocess.run(['git','-C',R,'ls-tree','--name-only',B,'fotos/'],capture_output=True,text=True).stdout.split()]
for d in dias:
    F=[]
    for l in gs(f'fotos/{d}.jsonl.gz').split('\n'):
        if not l.strip(): continue
        x=json.loads(l)
        if x.get('dep','?') in('football_match','table_tennis_match'): continue
        for m in x['merc']:
            for c in m['c']:
                F.append((x['t'],int(x['ev']),x.get('dep','?'),x['nombre'],x['comp'],x['inicio'],int(m['id']),m['n'],m['s'],m.get('vol'),int(c['id']),c['n'],c['s'],c['back'],c['vb'],c['lay'],res.get(int(c['id']))))
    f=pd.DataFrame(F,columns='t ev dep nombre comp inicio mid mn ms vol cid cn cs back vb lay res'.split())
    f['t']=pd.to_datetime(f.t);f['inicio']=pd.to_datetime(f.inicio)
    for c in 'dep nombre comp mn ms cn cs res'.split(): f[c]=f[c].astype('category')
    f.to_parquet(O+d+'.parquet',compression='zstd'); print(d,len(f),f.ev.nunique(),flush=True)
