"""Filtra las velas de Kalshi NBA a los mercados de TOTAL. argv: fichero velas, salida"""
import gzip,json,sys,re
n=m=0
with gzip.open(sys.argv[2],'wt',compresslevel=4) as o:
    try:
        for l in gzip.open(sys.argv[1],'rt'):
            n+=1
            if re.match(r'\{"k":"KXNBA(TOTAL|TEAMTOTAL|2HTOTAL|[1-4]QTOTAL|1HTOTAL)-',l):
                r=json.loads(l); m+=1
                o.write(json.dumps(dict(k=r['k'],m=r['m'],h=r['h'][-1:]),separators=(',',':'))+'\n')
    except EOFError: print('cortado')
print(sys.argv[1],n,m)
