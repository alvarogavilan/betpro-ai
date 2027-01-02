import json,collections as c,datetime as D
V=[json.loads(l) for l in open('arb/vistos.jsonl')]
print(len(V),c.Counter(v['estado'] for v in V))
by=c.defaultdict(c.Counter)
for v in V:
    d=D.datetime.utcfromtimestamp(v['t']-6*3600).date()
    k='tarde_sinref' if 'refs' not in v else 'tarde' if v['estado']=='tarde' else ('sinlinea' if v.get('linea') is None and 'linea' in v else 'hist<15' if v.get('pred') is None and (v['nmin'] or 0)<15 else 'predNone' if v.get('pred') is None else 'ok')
    by[str(d)][k]+=1
for d in sorted(by): print(d,dict(by[d]))
m=[v['min'] for v in V if v['estado']=='a tiempo']; print(sorted(m)[len(m)//2], c.Counter(int(x) for x in m))
