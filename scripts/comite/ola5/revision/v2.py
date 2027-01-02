import json,datetime as D
V=[json.loads(l) for l in open('arb/vistos.jsonl')]
DE={}
for l in open('arb/descanso.jsonl'):
    x=json.loads(l); DE[x['id']]=x
print(len(DE)); print(json.dumps(x)[:1500])
for v in V:
    if 'linea' in v and v['linea'] is None:
        d=DE.get(v['id'],{}); print(D.datetime.fromtimestamp(v['t'],D.UTC).strftime('%m-%d %H:%M'),v['nombre'][:60],v['nmin'],v['min'],'| descanso:',(d.get('linea_pre') or d.get('pre') or {}) if d else None)
