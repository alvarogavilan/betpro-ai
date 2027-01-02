import json,sys
R=json.load(open('sal/todo.json'))
R.sort(key=lambda r:r['enviado'])
for r in R:
    if r['tipo'] in sys.argv[1].split(','):
        x=r.get('resolver',{})
        print(r['enviado'][5:16],(r.get('inicio')or'')[5:16],r.get('num'),r['partido'][:45],'|',r['seleccion'][:40],r['cuota'],r.get('mercado'),r['importe'],r['estado'],r.get('marcador'),'P' if r.get('papel') else '',x.get('linea'),x.get('evento'),(r.get('liquidado')or'')[5:16], r.get('nota','')[:60])
