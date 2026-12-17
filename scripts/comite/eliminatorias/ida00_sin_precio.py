"""Contraste sin precio (2005-2019): % de empates a 90 en la vuelta según la ida.
Uso: python3 -I ida00_sin_precio.py <espn_calendario.jsonl.gz (release futbol-estructural)> <elim_espn.jsonl.gz>"""
import gzip, json, sys, numpy as np
from collections import defaultdict
def legs(path, slugs=None, hasta='2019-07-01'):
    F=[json.loads(l) for l in gzip.open(path,'rt')]
    F=[f for f in F if (slugs is None or f['slug'] in slugs) and f['fecha'][:10]<hasta]
    idx=defaultdict(list)
    for f in F:
        try: int(f['h']['g']); int(f['a']['g'])
        except: continue
        idx[frozenset((f['h']['id'],f['a']['id']))].append(f)
    out=[]
    for k,l in idx.items():
        l.sort(key=lambda f:f['fecha'])
        for i,f in enumerate(l):
            t=' '.join(f['notas']).lower()
            if '2nd leg' not in t: continue
            prev=[x for x in l[:i] if x['h']['id']==f['a']['id']]
            if not prev: continue
            ida=prev[-1]; d=int(ida['a']['g'])-int(ida['h']['g'])
            ida00=(int(ida['h']['g']),int(ida['a']['g']))==(0,0)
            et=f.get('estado') in ('STATUS_FINAL_AET','STATUS_FINAL_PEN') or 'extra time' in t or 'penalties' in t or 'aet' in t
            gh,ga=int(f['h']['g']),int(f['a']['g'])
            if d==0: emp = et or gh==ga
            else:
                emp = None if et else gh==ga
            out.append((f['fecha'][:4],d,ida00,emp))
    return out
for nom,o in (('ESPN calendario (Champions+previas) 2005-2019', legs(sys.argv[1],{'uefa.champions'})),
              ('ESPN eliminatorias 2017-2019 (todas, sin precio)', legs(sys.argv[2]))):
    print(nom)
    for k,c in (('ida 0-0',lambda r:r[2]),('ida empate no 0-0',lambda r:r[1]==0 and not r[2]),('|d|=1',lambda r:abs(r[1])==1),('|d|>=2',lambda r:abs(r[1])>=2)):
        s=[r[3] for r in o if c(r) and r[3] is not None]
        print('   %-20s n %4d empate a 90 %.3f'%(k,len(s),np.mean(s) if s else float('nan')))
