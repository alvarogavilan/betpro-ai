import json,collections as c
R=json.load(open('sal/todo.json'))
print('estado por tipo'); K=c.defaultdict(c.Counter)
for r in R: K[r['tipo']+('P' if r.get('papel') else '')][r['estado']]+=1
for k,v in K.items(): print(k,dict(v))
ids=c.Counter(r['id'] for r in R); print('ids repetidos',[i for i,n in ids.items() if n>1])
pp=c.defaultdict(list)
for r in R:
    if not r.get('papel') and r['tipo']!='directo_lab': pp[(r['partido'],r['enviado'][:10])].append(r['id'])
print('mismo partido real',[v for v in pp.values() if len(v)>1])
for r in sorted(R,key=lambda r:r['enviado']):
    if not r.get('papel') and r['tipo']!='directo_lab' and r['estado'] in('pendiente','sin_resultado'): print(r['enviado'][:16],r.get('inicio','')[:16],r['tipo'],r['partido'],r['seleccion'],r['estado'],r.get('importe'),r.get('nota','')[:60])
# balance
def b(r): return r['neto'] if 'neto' in r else r['importe']*((r.get('cuotaTomada')or r['cuota'])-1) if r['estado']=='ganada' else -r['importe'] if r['estado']=='perdida' else 0
for t in K:
    x=[r for r in R if r['tipo']==t and not r.get('papel') and r['estado'] in('ganada','perdida')]
    if x: print(t,len(x),'gan',sum(r['estado']=='ganada' for r in x),'bal',round(sum(map(b,x))),'apost',sum(r['importe'] for r in x))
num=c.defaultdict(list)
for r in R:
    if r.get('num'): num[(r['_f'][:10],r['num'])].append(r['id'])
print('num repetidos',{k:v for k,v in num.items() if len(v)>1})
