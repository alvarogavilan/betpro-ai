"""Filtra de la release poly-operaciones las operaciones de tenis de mesa y esports de partidos anteriores a CORTE.
Uso: python3 ops_mesa.py <dir con catalogo.jsonl.gz> <parte> <partes>   (necesita gh; deja cat.pkl y ops/)"""
import pickle, gzip, subprocess, sys, os, json
TT,ES,H=pickle.load(open('cat.pkl','rb'))   # salida de catalogo.py

import calendar; CORTE=calendar.timegm((2026,12,5,18,0,0))
ids=set()
for e in TT+ES:
    if e['partido'] and (e['ini'] or 0)<CORTE:
        for m in e['m']: ids.add(str(m['id']))
print(len(ids),'mercados',flush=True)
R='alvarogavilan/betpro-ai'
rid=subprocess.check_output(['gh','api',f'repos/{R}/releases/tags/poly-operaciones','--jq','.id'],text=True).strip()
A=[]
for p in (1,2,3):
    A+=[l.split('\t') for l in subprocess.check_output(['gh','api',f'repos/{R}/releases/{rid}/assets?per_page=100&page={p}','--jq','.[]|[.id,.name]|@tsv'],text=True).splitlines()]
A=[a for a in A if a[1].startswith('ops_') and a[1][4:11]>='2024-08']
K,N=int(sys.argv[1]),int(sys.argv[2])
os.makedirs('ops',exist_ok=True)
for i,(aid,n) in enumerate(sorted(A,key=lambda a:a[1])):
    if i%N!=K or os.path.exists('ops/'+n): continue
    p=subprocess.Popen(f'gh api -H "Accept: application/octet-stream" repos/{R}/releases/assets/{aid} | zcat',shell=True,stdout=subprocess.PIPE,text=True)
    k=0
    with gzip.open('ops/tmp_'+n,'wt',compresslevel=3) as o:
        for l in p.stdout:
            a=l.split('\t',2)
            if len(a)>2 and a[1] in ids: o.write(l); k+=1
    p.wait()
    os.rename('ops/tmp_'+n,'ops/'+n); print(n,k,p.returncode,flush=True)
