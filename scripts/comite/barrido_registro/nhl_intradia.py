"""Registro #65 (Simon, Management Science 2024): ¿se revierten los movimientos de la línea de ganador DENTRO del día?
Se prueba en la NHL con operaciones reales de Kalshi (KXNHLGAME) y Polymarket (2024-2027; release biblioteca-datos tnf__*).
P(local) por operación (Kalshi: «sí» del local = p, «no» del local = 1 − p, y al revés para el visitante; Polymarket: precio
del token). Precio temprano = mediana de las operaciones entre 6 h y 4 h antes; precio a −90 min = mediana de las
operaciones entre 120 y 90 min antes. Δ = (−90) − (temprano).
«Contra»: a −90 min comprar el lado que ha BAJADO si |Δ| ≥ u. «Sigue»: el que ha subido. Coste = precio + 1 c + comisión
(Kalshi 0,07·p·(1−p); Polymarket 0,05·p·(1−p)). Fases por fecha 50/25/25.
Uso: python3 -I nhl_intradia.py tnf__kalshi_nhl.jsonl.gz tnf__poly_nhl.jsonl.gz"""
import sys, json, gzip, math, statistics as st
from collections import defaultdict
K, PM = sys.argv[1:3]
G = []
ev = defaultdict(list)
for l in gzip.open(K, 'rt'):
    x = json.loads(l); ev[x['evento']].append(x)
for e, ms in ev.items():
    if len(ms) != 2: continue
    loc = [m for m in ms if m.get('lado_equipo') == 'casa']
    if len(loc) != 1 or loc[0]['resultado'] not in ('yes', 'no'): continue
    pts = []
    for m in ms:
        es_loc = m.get('lado_equipo') == 'casa'
        for mins, lado, p, q in m['ops']:
            pl = p if lado == 'y' else 1 - p
            pts.append((mins, pl if es_loc else 1 - pl))
    G.append(dict(t=loc[0]['inicio'], pts=pts, gana_l=loc[0]['resultado'] == 'yes', fee=0.07, src='kalshi'))
nk = len(G)
for l in gzip.open(PM, 'rt'):
    x = json.loads(l)
    if not x.get('final') or len(x.get('resultados') or []) != 2: continue
    try: fin = [float(v) for v in x['final']]
    except Exception: continue
    if sorted(fin) != [0.0, 1.0]: continue
    # el primer resultado es «A» (no sabemos local): se trata A como «local» de forma simétrica
    pts = [(mins, p if i == 0 else 1 - p) for mins, i, p, q in x['ops'] if 0 < p < 1]
    G.append(dict(t=x['inicio'], pts=pts, gana_l=fin[0] == 1.0, fee=0.05, src='poly'))
print(f'partidos: Kalshi {nk} · Polymarket {len(G) - nk}')
B = []
for g in G:
    tem = [p for m, p in g['pts'] if 240 <= m <= 360]; tar = [p for m, p in g['pts'] if 90 <= m <= 120]
    if len(tem) < 3 or len(tar) < 3: continue
    a, b = st.median(tem), st.median(tar)
    if not (0.08 <= b <= 0.92): continue
    B.append(dict(t=g['t'], d=b - a, p=b, gana_l=g['gana_l'], fee=g['fee'], src=g['src']))
B.sort(key=lambda x: x['t']); n = len(B)
c1, c2 = B[n // 2]['t'], B[3 * n // 4]['t']
for b in B: b['f'] = 'E' if b['t'] < c1 else 'L' if b['t'] < c2 else 'C'
print(f'con precio temprano y a −90 min: {n} · |Δ| medio {st.mean(abs(b["d"]) for b in B):.3f}')


def roi(b, lado_local):
    p = b['p'] if lado_local else 1 - b['p']; c = p + 0.01 + b['fee'] * p * (1 - p)
    gana = b['gana_l'] if lado_local else not b['gana_l']
    return (1 if gana else 0) / c - 1


def zr(x):
    k = len(x)
    if k < 30: return k, float('nan'), 0.
    mu = sum(x) / k; sd = (sum((v - mu) ** 2 for v in x) / (k - 1)) ** .5; return k, 100 * mu, mu / sd * math.sqrt(k)


t = lambda r: f'{r[1]:+6.1f}% n{r[0]:4d} z{r[2]:+.2f}'
# ¿predice Δ el resultado frente al precio a −90?
for a_, b_ in ((0, .01), (.01, .03), (.03, .06), (.06, 1)):
    xs = [b for b in B if a_ <= abs(b['d']) < b_]
    if not xs: continue
    sube = [(b['gana_l'] if b['d'] > 0 else not b['gana_l']) - (b['p'] if b['d'] > 0 else 1 - b['p']) for b in xs]
    print(f'   |Δ| {a_:.2f}-{b_:.2f}: n {len(xs)} · real − precio del lado que SUBE {100 * st.mean(sube):+.1f} pts')
FAM = PAS = 0; APR = []
for nom, contra in (('contra: comprar a −90 min el lado que ha bajado', True), ('sigue: comprar el lado que ha subido', False)):
    FAM += 1; res = []
    for u in (0.01, 0.02, 0.03, 0.05):
        Bk = {'E': [], 'L': [], 'C': []}
        for b in B:
            if abs(b['d']) < u: continue
            sube_l = b['d'] > 0; lado_l = (not sube_l) if contra else sube_l
            Bk[b['f']].append(roi(b, lado_l))
        res.append((f'|Δ| ≥{u:.2f}', zr(Bk['E']), zr(Bk['L']), zr(Bk['C'])))
    print(f'\n== {nom}')
    for et, e, l, c in res: print(f'   {et:10s} ENTRENO {t(e)} | ELEGIR {t(l)} | CIEGO {t(c)}')
    ok = [x for x in res if x[1][2] > 1 and x[2][2] > 1]
    if ok:
        PAS += 1; et, e, l, c = max(ok, key=lambda x: x[2][2]); a = c[1] > 0 and c[2] > 1.65 and c[0] >= 80
        print(('   ✅ APRUEBA ' if a else '   ✗ elegida, falla a ciegas ') + f'«{et}» CIEGO {t(c)}')
        if a: APR.append((nom, et))
    else: print('   → ninguna pasa ENTRENO+ELEGIR')
print(f'\nRESUMEN: {FAM} familias, {FAM * 4} variantes · pasan ENTRENO+ELEGIR {PAS} · aprueban {len(APR)}: {APR or "ninguna"}')
