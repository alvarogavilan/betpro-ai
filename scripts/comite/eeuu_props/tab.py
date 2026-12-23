"""Tabla de pares Más/Menos: tab.py liga ficheros... -> pares_<liga>.csv.gz  (sin resultados)"""
import sys,gzip,json,csv
from datetime import datetime
liga=sys.argv[1]; zz=gzip.open(f'pares_{liga}.csv.gz','wt'); o=csv.writer(zz)
o.writerow('e,t,prov,tipo,quien,lo,oo,ou,lv,vo,vu,pre'.split(','))
import collections; st=collections.Counter()
seen=set()
for f in sys.argv[2:]:
  for l in gzip.open(f,'rt'):
    r=json.loads(l); 
    if r['e'] in seen: continue
    seen.add(r['e'])
    for pv,ps in r['props'].items():
        g=collections.OrderedDict()
        for x in ps: g.setdefault((x[0],x[1]),[]).append(x)
        for (tp,q),v in g.items():
            i=0; us=set(); v=v[:]
            while v:
                a=v.pop(0); b=None
                for j,y in enumerate(v):
                    if y[3]==a[3] and y[6]==a[6] and (not a[4] or not y[4] or a[4]!=y[4]): b=v.pop(j); break
                if b is None and 'Milestones' not in tp and v:
                    for j,y in enumerate(v):
                        if y[3]==a[3] and y[3] is not None and (not a[4] or not y[4] or a[4]!=y[4]): b=v.pop(j); a=a[:]; b=b[:]; a[5]=a[6]=b[5]=b[6]=None; break
                if b is None:
                    if 'Milestones' in tp or 'corer' in tp or tp.startswith(('Player to','To ')) : 
                        o.writerow([r['e'],r['t'],pv,tp,q,a[3],a[2],'',a[6],a[5],'',int((a[7]or'9')<=r['t'])]); st['uno']+=1
                    else: st['suelto']+=1
                    continue
                if a[4]=='u' or b[4]=='o': a,b=b,a
                k=(a[3],a[6])
                if k in us: continue
                us.add(k)
                o.writerow([r['e'],r['t'],pv,tp,q,a[3],a[2],b[2],a[6],a[5],b[5],int((a[7]or'9')<=r['t'])]); st['par']+=1
zz.close(); print(liga,st)
