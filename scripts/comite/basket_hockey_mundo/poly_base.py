"""Precios ejecutables previos de Polymarket por mercado y lado. Uso: python3 poly_base.py <dir datos> <salida.pkl>
Ventanas (horas antes del inicio): cierre [6 h, 10 min], t60 [12 h, 60 min], pronto [48 h, 20 h]. Precio comprable del lado s: compra de un
tomador de s a p, o venta de un tomador del lado contrario a q (→ 1−q). Se guarda el último de cada ventana."""
import sys, gzip, json, collections, pickle, re
DD, OUT = sys.argv[1:3]
V = {'cierre': (6 * 3600, 600), 't60': (12 * 3600, 3600), 'pronto': (48 * 3600, 20 * 3600)}
GR = {'ncaam': r'ncaa-cbb|cbb|ncaab', 'ncaaw': r'cwbb', 'hockey': r'(ahl|khl|dehl|snhl|cehl|shl)-2026|liiga-games|hockeychl-games|iihf|.*olympics-hockey', 'basket': r'.*'}
M = {}
for l in gzip.open(f'{DD}/poly_catalogo.jsonl.gz', 'rt'):
    e = json.loads(l); g = next(k for k, r in GR.items() if re.fullmatch(r, e['serie']))
    for m in e['m']:
        M[str(m['id'])] = dict(ev=e['ev'], g=g, serie=e['serie'], t=e['t'], slug=e['slug'], mt=m['mt'] or '-', q=m['q'], l=m['l'], lados=m['lados'], res=m['res'], gi=m['gi'] or e['ini'], v=m['v'], p={k: [None, None] for k in V}, npre=0, vpre=0.0, bs=[None, None])
for l in gzip.open(f'{DD}/poly_ops.tsv.gz', 'rt'):
    t, i, o, op, p, a = l.rstrip('\n').split('\t'); m = M[i]; d = m['gi'] - int(t); o = int(o); p = float(p)
    if o not in (0, 1) or d < 600: continue
    m['npre'] += 1; m['vpre'] += p * float(a)
    s, x = (o, p) if op == 'B' else (1 - o, 1 - p)
    if not .01 <= x <= .99: continue
    for k, (hi, lo) in V.items():
        if lo <= d <= hi:
            u = m['p'][k][s]
            if u is None or d <= u[0]: m['p'][k][s] = (d, x)
L = list(M.values()); pickle.dump(L, open(OUT, 'wb'))
C = collections.defaultdict(lambda: [0] * 5)
for m in L:
    c = C[(m['g'], m['serie'], m['mt'])]; c[0] += 1
    for j, k in enumerate(('cierre', 't60', 'pronto'), 1): c[j] += any(m['p'][k])
    c[4] += all(m['p']['cierre'])
for k, c in sorted(C.items(), key=lambda x: (x[0][0], -x[1][0])):
    if c[1]: print(k, 'mercados', c[0], 'con cierre', c[1], 't60', c[2], 'pronto', c[3], 'dos lados', c[4])
