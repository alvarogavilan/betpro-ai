import sys; sys.path.insert(0,"/home/user/ag_datos/ola5/rapidos/prog")
from base import *
import gzip,json,subprocess,urllib.request,os
U='https://github.com/alvarogavilan/betpro-ai/releases/download/biblioteca-libro/smk_%s.jsonl.gz'
T='/tmp/claude-0/s/121186258727/scratchpad/smk.gz'
dd=pd.date_range('2026-12-11','2026-12-31').strftime('%Y-%m-%d')
F={}
for d in dd:
    subprocess.run(['curl','-sL','-m','90','-o',T,U%d],check=True); n=0
    for l in gzip.open(T,'rt'):
        x=json.loads(l)
        if 'merc' not in x or x.get('dep') in('football_match','table_tennis_match'): continue
        h=(pd.Timestamp(x['inicio'])-pd.Timestamp(x['t'])).total_seconds()/3600
        for m in x['merc']:
            for c in m['c']:
                k=int(c['id'])
                if k not in F and c.get('back'): F[k]=(k,round(h,2),c['back'],c.get('lay'),c.get('vb')); n+=1
    print(d,n,len(F),flush=True)
os.remove(T)
pd.DataFrame(F.values(),columns='cid h backA layA vbA'.split()).to_parquet(D+'_apert.parquet')
