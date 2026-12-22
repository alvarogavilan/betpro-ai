"""Familia 8: derivados de una casa real (DraftKings, publicados por la API de ESPN) con apertura y última cuota previa. Uso: f8 <espn_dk.jsonl.gz> --ver"""
import sys, gzip, json, collections
C = collections.Counter(); ej = {}; U = collections.Counter(); n = 0
for l in gzip.open(sys.argv[1], 'rt'):
    r = json.loads(l); n += 1
    for p in r['ps']:
        C[p['k']] += 1; U[(p.get('u') or '')[:16] <= r['f'][:16]] += 1
        if len(ej.setdefault(p['k'], [])) < 3: ej[p['k']].append({a: b for a, b in p.items() if a != 'k'})
    if n == 3: print(r['f'], r['n'], r['res'], str(r['stats'])[:500], r['ke'][:3], r['ref'])
print(n, dict(U)); [print(k, c, json.dumps(ej[k])[:420]) for k, c in C.most_common(45)]
