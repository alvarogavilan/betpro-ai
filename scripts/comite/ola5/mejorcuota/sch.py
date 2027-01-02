import gzip,json,collections
tot=collections.Counter();bk=collections.defaultdict(collections.Counter)
import glob
for f in sorted(glob.glob('/home/user/ag_datos/mapa/ligas/mapa__ligas_*.gz')):
    try:
        for i,l in enumerate(gzip.open(f,'rt')):
            o=json.loads(l)
            if i==1500: print(f[-14:],json.dumps(o)[:1300])
            k=(o.get('s'),o.get('l'),o.get('y') or str(o.get('t'))[:4]); tot[k]+=1
            for c in {x.get('c') for x in o.get('od',[])}: bk[k][c]+=1
    except Exception as e: print(f,e)
for k in sorted(tot,key=str): print(k,tot[k],dict(bk[k].most_common(30)) if k[2] in(2015,2019,2022,2024,'2022') else len(bk[k]))
