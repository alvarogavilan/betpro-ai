"""Diagnóstico de la única regla positiva en las tres fases (K4: ITF, oferta de compra ≥0,90 → comprar al líder 1 min después). No aprueba nada.
Uso: python3 -I kalshi_rematar_diag.py <dir_kalshi> <salida.txt>"""
import sys, os, gzip, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from collections import defaultdict
from motor import *
D = sys.argv[1]; LOG = open(sys.argv[2], 'w')
def P(*a): s = ' '.join(map(str, a)); print(s); LOG.write(s + '\n')
MK = {}
for l in gzip.open(f'{D}/kalshi_mercados.jsonl.gz', 'rt'):
    m = json.loads(l)
    if m['serie'] in ('KXITFMATCH', 'KXITFWMATCH'): MK[m['ticker']] = m
tot = defaultdict(set); [tot[fase(m['ini'])].add(m['event_ticker']) for m in MK.values() if m.get('ini')]
S = defaultdict(list); visto = set(); ev = defaultdict(set); esp = []
def lineas():
    try: yield from gzip.open(f'{D}/kalshi_velas.jsonl.gz', 'rt')
    except EOFError: return
for l in lineas():
    x = json.loads(l); m = MK.get(x['t'])
    if not m or not x.get('m1'): continue
    f = fase(x['i']); ev[f].add(m['event_ticker']); v = np.array(x['m1'], dtype=float); v = v[(v[:, 1] == v[:, 1]) & (v[:, 2] == v[:, 2])]
    w = np.nonzero((v[:, 0] >= 10) & (v[:, 0] <= 300) & (v[:, 1] >= .9))[0]
    if not len(w) or m['event_ticker'] in visto: continue
    y = float(m['result'] == 'yes'); j = v[:, 0].searchsorted(v[w[0], 0] + 1 - 1e-3)
    if j >= len(v): S['sin vela posterior', f].append(y); continue
    r = v[j]; a = r[2]; esp.append(r[0] - v[w[0], 0])
    if a - r[1] > .06: S['diferencial > 6 c (no se compra)', f].append(y); continue
    if a > .98: S['venta > 0,98 (no se compra)', f].append(y); continue
    visto.add(m['event_ticker']); c = a + .07 * a * (1 - a); g = y / c - 1
    S['1 regla (venta de cierre)', f].append(g); S['2 con 1 c de deslizamiento', f].append(y / (c + .01) - 1); h = r[5]
    if r[4] > 0: S['3 solo si hubo operaciones ese minuto', f].append(g)
    if h == h and h < .995: S['4 a la venta MÁS ALTA del minuto', f].append(y / (h + .07 * h * (1 - h)) - 1)
    if r[4] >= 50: S['5 ≥50 contratos ese minuto', f].append(g)
    S['hombres' if m['serie'] == 'KXITFMATCH' else 'mujeres', f].append(g)
P('eventos ITF totales por fase', {k: len(v) for k, v in tot.items()}, '· en la muestra', {k: len(v) for k, v in ev.items()}, '· espera hasta la compra (min) p50/p90', np.percentile(esp, [50, 90]).round(1))
for k in sorted({k for k, _ in S}): P(f'{k:42s}', ' | '.join(f'{n} n {st(S[k, f])[0]:4d} ' + (f'media {st(S[k, f])[1]:5.1f} %' if 'compra)' in k and 'regla' not in k or 'sin vela' in k else f'{st(S[k, f])[1]:+5.1f} % z {st(S[k, f])[2]:+.2f}') for f, n in (('E', 'ENTRENO'), ('L', 'ELEGIR'), ('C', 'CIEGO'))))
