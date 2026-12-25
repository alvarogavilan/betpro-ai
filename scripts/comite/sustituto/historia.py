"""Historia de cuotas y alineaciones. Uso: historia.py <dir> <ligas,separadas> <alineaciones desde> <cuotas desde> <hasta>"""
import os,sys,gzip,json,re,datetime as dt,concurrent.futures as cf
D=os.path.dirname(os.path.abspath(__file__)); sal,ls,d0,d1,d2=sys.argv[1:6]
a=open(D+'/proximos.py').read(); sys.argv=['','/dev/null']; exec(a[:a.index('hoy=dt.')]); props=uno; b=open(D+'/descarga.py').read(); exec(b[b.index("Q=["):b.index('ev=[(d[')].replace('def uno','def alin').replace('>3000','>15000'))
A,Z=dt.date.fromisoformat(d0),dt.date.fromisoformat(d2); n=[0,0,0]
with cf.ThreadPoolExecutor(8) as ex, gzip.open(f'{sal}/hist_{ls.split(",")[0]}.jsonl.gz','wt') as h, gzip.open(f'{sal}/dk_{ls.split(",")[0]}.jsonl.gz','wt') as k:
    for l in ls.split(','):
        E={e['id']:(l,e['id'],e['date'],e['name'],{q['homeAway']:q['team']['id'] for q in e['competitions'][0]['competitors']}) for r in ex.map(lambda x:g(f'{S}/{l}/scoreboard?dates={A+dt.timedelta(days=x):%Y%m%d}&limit=300'),range((Z-A).days+1)) for e in r.get('events') or [] if e.get('status',{}).get('type',{}).get('completed')}
        for r in ex.map(alin,[e[:3] for e in E.values()]):
            if r and r['j']: h.write(json.dumps(r,separators=(',',':'),ensure_ascii=False)+'\n'); n[0]+=1
        for r in ex.map(props,[e for e in E.values() if e[2][:10]>=d1]):
            n[1]+=1
            if r['ps']: k.write(json.dumps(r,separators=(',',':'),ensure_ascii=False)+'\n'); n[2]+=1
        print(l,'alineaciones',n[0],'mirados',n[1],'con cuotas',n[2],round((time.time()-T0)/60,1),'min',flush=True)
