import json,glob,collections as c
R=[]
for f in glob.glob('reg/picks/*/*.json'):
    try: d=json.load(open(f))
    except Exception as e: print('MAL',f,e); continue
    d['_f']=f[10:]; R.append(d)
json.dump(R,open('sal/todo.json','w'))
print(len(R)); print(json.dumps(R[-1])[:900])
K=c.defaultdict(list)
for r in R: K[(r.get('metodo') or r.get('tipo') or r.get('origen') or '?',bool(r.get('papel')))].append(r)
for k,v in sorted(K.items(),key=lambda x:-len(x[1])): print(k,len(v),c.Counter(str(x.get('resultado')) for x in v).most_common(5))
