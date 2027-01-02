# SOLO RECUENTOS: partidos universitarios con total que la fórmula nunca usó
import io,contextlib,gzip,json,glob,collections,sys
src=open('/home/user/betpro-ai/scripts/comite/linea_rara/estudio.py').read().split("if __name__")[0]
with contextlib.redirect_stdout(io.StringIO()): exec(src)
u[['id','d','y','lat','lon','ap','cl','pts','x','dv','dd','campo','casa','hid']].to_pickle('../u_formula.pkl')
S=set(str(i).lstrip('u') for i in pd.read_pickle('/home/user/ag_datos/trara/uni_x.pkl').id); print('tabla fórmula',len(u),u.y.value_counts().to_dict())
al={}
for p in ('/home/user/ag_datos/beis/beisuni__*.gz','/home/user/ag_datos/ola3_uni_mercados/beisuni3__*.gz'):
    for f in sorted(glob.glob(p)):
        for l in gzip.open(f,'rt'):
            x=json.loads(l)
            o=[c for c in x.get('od') or [] if 'live' not in (c.get('c') or '').lower() and ((c.get('op') or {}).get('total') or c.get('to') or (c.get('cl') or {}).get('total'))]
            al.setdefault(str(x['id']),{'d':x['d'],'n':0,'ap':0,'sede':x.get('sede')}); al[str(x['id'])]['n']=max(al[str(x['id'])]['n'],len(o)); al[str(x['id'])]['ap']=max(al[str(x['id'])]['ap'],sum(bool((c.get('op') or {}).get('total')) for c in o))
T=[(k,v) for k,v in al.items() if v['n']]; N=[(k,v) for k,v in T if k not in S]
print('con algún total',len(T),'| fuera de la tabla',len(N)); print(collections.Counter(v['d'][:7] for k,v in N)); print('con apertura',collections.Counter(v['d'][:7] for k,v in N if v['ap']))
json.dump([k for k,v in N],open('../ids_fuera.json','w'))
