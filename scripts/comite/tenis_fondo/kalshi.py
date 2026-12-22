"""Tenis a fondo · Kalshi: precio REALMENTE comprable (yes_ask de la vela de 1 min siguiente a la señal; para el «no», 1 − yes_bid) y comisión 0,07·p(1−p)·mult.
K1 nivel × precio antes de empezar;  K2 mapa previo × actual × minuto;  K3 salto brusco (break);  K4 rematar;  K5 movimiento −24/−12/−6 h → −1 h;
K6 sets, juegos, hándicap y demás mercados antes y en directo;  K7 Polymarket contra Kalshi (el que se retrasa).
Uso: python3 -I kalshi.py <dir> <est.pkl|-> <salida.txt> [ciego]"""
import sys, os, gzip, json, re, pickle, unicodedata
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from collections import Counter, defaultdict
from motor import *
D, EST, OUT = sys.argv[1:4]; CIEGO = len(sys.argv) > 4 and sys.argv[4]; LOG = open(OUT, 'w')
def P(*a): s = ' '.join(map(str, a)); print(s, flush=True); LOG.write(s + '\n')
z = lambda s: re.sub(r'[^a-z ]', ' ', unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower()).split()
SER = {s['t']: s for s in json.load(open(f'{D}/kalshi_series.json'))}
MK = {}
for l in gzip.open(f'{D}/kalshi_mercados.jsonl.gz', 'rt'): m = json.loads(l); MK[m['ticker']] = m
GAN = re.compile(r'MATCH$|WINNER$|GAME$|WINS?$')
def niv(s):
    s = s.upper(); pre = 'set ' if 'SETWINNER' in s else ''
    return pre + ('itf' if 'ITF' in s else 'menor' if 'CHALLENGER' in s or '125' in s else 'dobles' if 'DOUBLE' in s else 'exhib' if 'EXHIB' in s else 'principal')
BD = lambda x, cs: next((f'{a:.2f}-{b:.2f}' for a, b in zip(cs, cs[1:]) if a <= x < b), None)
CO = [.02, .1, .2, .35, .5, .65, .8, .9, .98]
B = Libro(); chk = Counter(); EVG = defaultdict(list)
def fila(v, t, atras=1e9):
    """última vela cerrada en el minuto t o antes"""
    i = v[:, 0].searchsorted(t, 'right') - 1
    return None if i < 0 or t - v[i, 0] > atras else v[i]
def ask(v, t, lado, espera=1.0, maxsp=.06):
    """precio comprable en la primera vela cerrada ≥ «espera» min tras la señal (tope: diferencial ≤ 6 c)"""
    i = v[:, 0].searchsorted(t + espera - 1e-3); r = v[min(i, len(v) - 1)] if i < len(v) else v[-1]
    b, a = r[1], r[2]
    if not (b == b and a == a) or a - b > maxsp or a <= 0 or b <= 0: return None
    return float(a) if lado == 0 else float(1 - b)
def pon(fam, var, m, lado, p, clave=None):
    if p is None or not .02 <= p <= .98: return
    mu = float((SER.get(m['serie']) or {}).get('mult') or 1); y = float((m['result'] == 'yes') == (lado == 0))
    B.pon(fam, var, m['_i'], clave or m['event_ticker'], p, y, p + .07 * mu * p * (1 - p))
nv = 0
def lineas(f):
    try: yield from gzip.open(f, 'rt')
    except EOFError: chk['fichero cortado al parar la descarga (muestra al azar)'] += 1
for l in lineas(f'{D}/kalshi_velas.jsonl.gz'):
    x = json.loads(l); m = MK.get(x['t'])
    if not m or not x.get('m1'): chk['sin velas'] += 1; continue
    v = np.array(x['m1'], dtype=float); m['_i'] = x['i']; nv += 1
    v = v[(v[:, 1] == v[:, 1]) & (v[:, 2] == v[:, 2])]
    if len(v) < 3: chk['sin libro'] += 1; continue
    g = niv(m['serie']); gan = GAN.search(m['serie']); chk[('ganador ' if gan else 'otro ') + g] += 1
    if gan:
        EVG[m['event_ticker']].append((m, v, x.get('h1')))
    else:
        r = fila(v, -5)
        tipo = re.sub(r'^KX', '', m['serie'])
        for l_, nom in ((0, 'sí'), (1, 'no')):
            p = ask(v, -5, l_); b = BD(p, CO) if p else None
            if b: pon('K6 otros mercados, antes', f'{tipo} {nom} {b}', m, l_, p); pon('K6 otros mercados, antes', f'{tipo} {nom}', m, l_, p)
            for mi in (20, 45, 75):
                r = fila(v, mi, 10)
                if r is None: continue
                p = ask(v, mi, l_); b = BD(p, CO) if p else None
                if b: pon('K6b otros mercados, en directo', f'{tipo} {nom} {b}', m, l_, p)
for ev, ms in EVG.items():
    for m, v, h1 in ms:
        g = niv(m['serie']); r = fila(v, -5)
        # con los dos mercados del partido se compra «sí» de cada uno; «no» equivale al «sí» del otro → solo «sí»
        p0 = None
        if r is not None and r[1] == r[1] and r[2] == r[2] and r[2] - r[1] <= .1: p0 = (r[1] + r[2]) / 2
        p = ask(v, -5, 0); b = BD(p, CO) if p else None
        if b: pon('K1 nivel × precio', f'{g} {b}', m, 0, p, m['ticker']); pon('K1 nivel × precio', f'{m["serie"]} {b}', m, 0, p, m['ticker'])
        if p0 is None: continue
        bp = BD(p0, CO)
        for mi in (30, 60, 90, 120):
            q = fila(v, mi, 6)
            if q is None or not (q[2] - q[1] <= .06): continue
            b = BD((q[1] + q[2]) / 2, CO)
            if b: a = ask(v, mi, 0); pon('K2 mapa', f'{"set " if g.startswith("set") else ""}previo {bp} ahora {b} min{mi}', m, 0, a, m['ticker']); pon('K2b mapa sin minuto', f'{g} previo {bp} ahora {b}', m, 0, a, m['ticker'])
        w = v[(v[:, 0] >= 3) & (v[:, 0] <= 300)]
        if len(w) > 5:
            md = (w[:, 1] + w[:, 2]) / 2; hecho = set()
            for i in range(1, len(w)):
                j = w[:, 0].searchsorted(w[i, 0] - 3.01)
                if j >= i or not .08 <= md[i] <= .92: continue
                d = md[i] - md[j]
                for X in (.08, .15, .25):
                    if abs(d) >= X and X not in hecho:
                        hecho.add(X)
                        for l_, nom in ((0 if d > 0 else 1, 'seguir'), (1 if d > 0 else 0, 'en contra')):
                            for esp in (1, 4): pon('K3 salto (break)', f'{g} ≥{X:.2f} +{esp} min {nom}', m, l_, ask(v, w[i, 0], l_, esp))
            for U in (.90, .93, .95, .97):
                k = np.nonzero((w[:, 0] >= 10) & (w[:, 1] >= U))[0]
                if len(k): pon('K4 rematar', f'{g} oferta de compra ≥{U:.2f} → líder', m, 0, ask(v, w[k[0], 0], 0)); 
                k = np.nonzero((w[:, 0] >= 10) & (w[:, 2] <= 1 - U))[0]
                if len(k): pon('K4 rematar', f'{g} venta ≤{1 - U:.2f} → el casi perdido', m, 0, ask(v, w[k[0], 0], 0))
        if h1:
            h = np.array(h1, dtype=float); q1 = fila(h, -60, 240)
            if q1 is not None and q1[2] - q1[1] <= .06:
                for H in (24, 12, 6):
                    q0 = fila(h, -60 * H, 720)
                    if q0 is None or not q0[2] - q0[1] <= .1: continue
                    d = (q1[1] + q1[2] - q0[1] - q0[2]) / 2
                    for u in (.03, .06, .10):
                        if d >= u: pon('K5 movimiento previo', f'−{H} h sube ≥{u:.2f} → seguir', m, 0, ask(v, -59, 0))
                        if d <= -u: pon('K5 movimiento previo', f'−{H} h baja ≥{u:.2f} → en contra', m, 0, ask(v, -59, 0))
if EST != '-':
    R = pickle.load(open(EST, 'rb')); IX = defaultdict(list)
    for e in R:
        if e['dobles'] or not len(e['ml']['ops']): continue
        for w in set(z(e['jug'][0])[1:] + z(e['jug'][1])[1:]): IX[(w, int(e['ini'] // 86400))].append(e)
    for ev, ms in EVG.items():
        for m, v, h1 in ms:
            n = set(z(m.get('yes_sub_title') or ''))
            if not n or 'SETWINNER' in m['serie']: continue
            otros = [set(z(k[0].get('yes_sub_title') or '')) for k in ms if k[0] is not m]
            if len(otros) != 1: continue
            hit = None
            for w in n:
                for dd in (-1, 0, 1):
                    for e in IX.get((w, int(m['_i'] // 86400) + dd), []):
                        a, b = [set(z(j)[1:]) for j in e['jug']]
                        if a & n and b & otros[0]: hit = (e, 0)
                        elif b & n and a & otros[0]: hit = (e, 1)
            if not hit: chk['K7 sin cruce'] += 1; continue
            e, l_ = hit; chk['K7 cruzados'] += 1; dt = (m['_i'] - e['ini']) / 60; ops = e['ml']['ops']
            for mi in (-10, 20, 40, 60, 90):
                q = ultimo(ops, mi + dt, 1.5 if mi > 0 else 30, l_); r = fila(v, mi, 10)
                if q is None or r is None or not r[2] - r[1] <= .06: continue
                f = 'antes' if mi < 0 else 'directo'
                for u in (.02, .04, .08):
                    if q - r[2] >= u: pon('K7 Polymarket contra Kalshi', f'{f}: Polymarket ≥{u:.2f} por encima de la venta de Kalshi → comprar en Kalshi', m, 0, ask(v, mi, 0), m['ticker'])
                    if r[1] - q >= u:
                        c = compra(ops, l_, mi + dt + .2, mi + dt + 3)
                        if c: B.pon('K7 Polymarket contra Kalshi', f'{f}: Kalshi ≥{u:.2f} por encima → comprar en Polymarket', e['ini'], (e['id'], l_), c[1], float(m['result'] == 'yes'))
P('mercados con velas', nv, dict(chk)); r = B.examen(P, ver_ciego=CIEGO or False); pickle.dump(r, open(OUT + '.pkl', 'wb'))
