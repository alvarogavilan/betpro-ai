"""Añade a nuevos.jsonl.gz las alineaciones y estadísticas de los partidos acabados. Uso: actualiza.py <nuevos.jsonl.gz> <desde AAAA-MM-DD>"""
import sys,os,gzip,json,datetime as dt,concurrent.futures as cf
D=os.path.dirname(os.path.abspath(__file__)); sal,des=sys.argv[1:3]; a=open(D+'/descarga.py').read(); exec(a[:a.index('ev=[(d[')]); LIG=[l for l in open(D+'/proximos.py').read().split("LIG='")[1].split("'")[0].split()]
V=[json.loads(l) for l in gzip.open(sal,'rt')] if os.path.exists(sal) else []; ya={v['ev'] for v in V}; hoy=dt.datetime.now(dt.timezone.utc).date(); d0=max(dt.date.fromisoformat(des),hoy-dt.timedelta(days=6)) if V else dt.date.fromisoformat(des)
ds=[(l,d0+dt.timedelta(days=k)) for l in LIG for k in range((hoy-d0).days+1)]
with cf.ThreadPoolExecutor(8) as ex:
    E={e['id']:(l,e['id'],e['date']) for (l,_),r in zip(ds,ex.map(lambda x:g(f'{S}/{x[0]}/scoreboard?dates={x[1]:%Y%m%d}&limit=300'),ds)) for e in r.get('events') or [] if e.get('status',{}).get('type',{}).get('completed') and e['id'] not in ya}
    N=[r for r in ex.map(uno,E.values()) if r and r['j']]
with gzip.open(sal,'wt') as o:
    for v in V+N: o.write(json.dumps(v,separators=(',',':'),ensure_ascii=False)+'\n')
print('acabados nuevos',len(N),'de',len(E),'total',len(V+N))
