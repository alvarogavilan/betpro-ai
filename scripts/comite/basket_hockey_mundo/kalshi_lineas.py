"""Totales y hándicap de Kalshi: línea principal (la de precio previo más cercano a 0,50) y escalera. Uso: python3 kalshi_lineas.py <dir>
Inicio = hora del ticker o expected_expiration − 3 h. Descriptivo por fase del protocolo: casi todo es posterior a marzo de 2026."""
import sys, os, gzip, json, glob, re, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from motor import probar, informe, est
from protocolo import CORTES
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'descarga.py')).read(); ns = {}
exec('import re, time, calendar\n' + src[src.index('def ts(s)'):src.index('RX = re.compile')], ns); ts, inicio = ns['ts'], ns['inicio_ticker']
def linea(m):
    if m.get('floor_strike') is not None: return float(m['floor_strike'])
    r = re.search(r'(\d+(?:\.\d+)?)', m.get('yes_sub_title') or ''); return float(r[1]) if r else np.nan


c = lambda x: x + .07 * x * (1 - x); LN = []; ES = []
for f in sorted(glob.glob(f'{sys.argv[1]}/kalshi_KX*.jsonl.gz')):
    s = os.path.basename(f)[9:].split('.')[0]
    if not re.search('TOTAL|SPREAD', s): continue
    g = 'ncaaw' if s.startswith('NCAAW') else 'ncaam' if s.startswith('NCAAM') else 'basket'; ev = collections.defaultdict(list)
    for l in gzip.open(f, 'rt'):
        m = json.loads(l)
        if m['result'] not in ('yes', 'no'): continue
        gi = inicio(m['event_ticker']) or (ts(m['expected_expiration_time']) - 3 * 3600 if m.get('expected_expiration_time') else None)
        if gi is None: continue
        Y = N = None
        for t, y, q, side in m['tr']:
            d = gi - ts(t); y = float(y)
            if not 600 <= d <= 6 * 3600 or not 0 < y < 1: continue
            if side == 'yes' and (Y is None or d <= Y[0]): Y = (d, y)
            if side == 'no' and (N is None or d <= N[0]): N = (d, 1 - y)
        if not Y and not N: continue
        p = ((Y[1] if Y else 1 - N[1]) + (1 - N[1] if N else Y[1])) / 2; w = float(m['result'] == 'yes'); fa = 0 if gi < CORTES[g][0] else 1 if gi < CORTES[g][1] else 2
        o = dict(s=s, g=g, gi=gi, p=p, w=w, F=fa, k=linea(m), Y=w / c(Y[1]) - 1 if Y else np.nan, N=(1 - w) / c(N[1]) - 1 if N else np.nan, e=m['event_ticker']); ev[m['event_ticker']].append(o); ES.append(o)
    for e, x in ev.items():
        b = min(x, key=lambda o: abs(o['p'] - .5))
        if abs(b['p'] - .5) <= .15: LN.append(b)
A = lambda L, k: np.array([o[k] for o in L]); S = A(LN, 's'); F = A(LN, 'F'); Y, N = A(LN, 'Y'), A(LN, 'N')
for s in sorted(set(S)):
    x = S == s; a, b = ('más', 'menos') if 'TOTAL' in s else ('cubre el equipo del mercado', 'no cubre'); kk = A(LN, 'k'); md = np.nanmedian(kk[x])
    probar(f'K8 {s}', a, Y, x, F, 60); probar(f'K8 {s}', b, N, x, F, 60)
    probar(f'K8 {s}', f'línea alta (> mediana): {a}', Y, x & (kk > md), F, 60); probar(f'K8 {s}', f'línea alta: {b}', N, x & (kk > md), F, 60)
    probar(f'K8 {s}', f'línea baja: {a}', Y, x & (kk <= md), F, 60); probar(f'K8 {s}', f'línea baja: {b}', N, x & (kk <= md), F, 60)
informe('Kalshi, totales y hándicap', 2)
print('\nEscalera completa (z por partido): resultado − precio del «sí» por tramo')
E = collections.defaultdict(lambda: collections.defaultdict(list))
for o in ES: E[(o['s'], min(4, int(o['p'] * 5)))][o['e']].append((o['w'] - o['p'], o['Y'], o['N']))
for (s, q), v in sorted(E.items()):
    d = np.array([np.mean([t[0] for t in x]) for x in v.values()]); yy = np.array([np.nanmean([t[1] for t in x]) for x in v.values() if any(t[1] == t[1] for t in x)]); nn = np.array([np.nanmean([t[2] for t in x]) for x in v.values() if any(t[2] == t[2] for t in x)])
    if len(d) >= 60: print(f'  {s:16s} {q * .2:.1f}-{q * .2 + .2:.1f} partidos {len(d):5d} {100 * d.mean():+5.1f} pp z {est(d)[2]:+.2f} · sí {est(yy)[1]:+6.1f}% · no {est(nn)[1]:+6.1f}% z {est(nn)[2]:+.2f}')
