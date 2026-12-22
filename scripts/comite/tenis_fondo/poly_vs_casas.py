"""Tenis a fondo · Polymarket frente a las casas (circuito principal, ~21 casas, cierre) y movimientos de línea.
V1 el precio de Polymarket 10 min antes manda: apostar en la casa cuando su cuota de cierre paga más (mejor cuota / casa media / mejor con tope)
V2 la línea de las casas se mueve apertura→cierre ≥2/4/7 pp: comprar en Polymarket (primera compra real de −2 a +5 min) a favor o en contra
V3 movimiento propio de Polymarket (−24 h, −12 h, −6 h → −30 min): seguir / en contra, compra real de −30 a −1 min, todos los niveles
V4 desacuerdo Polymarket − casas ≥2/4 pp: comprar en Polymarket el lado que las casas ven más probable / menos probable (−2…+5 min)
Fases por fecha del motor (01-07-2026 / 01-10-2026).
Uso: python3 -I poly_vs_casas.py <est.pkl> <repo> <salida.txt> [ciego]"""
import sys, os, re, pickle, unicodedata
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd
from motor import *
from collections import defaultdict, Counter
R = pickle.load(open(sys.argv[1], 'rb')); CIEGO = len(sys.argv) > 4 and sys.argv[4]; LOG = open(sys.argv[3], 'w')
def P(*a): s = ' '.join(map(str, a)); print(s, flush=True); LOG.write(s + '\n')
z = lambda s: re.sub(r'[^a-z ]', ' ', unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower()).split()
C = pd.read_parquet(os.path.join(sys.argv[2], 'biblioteca_datos/tenis/cuotas_atp_wta_2025_2026.parquet')); C['t'] = pd.to_datetime(C.start_time_utc, utc=True, errors='coerce'); C = C.dropna(subset=['t', 'winner_open_prob', 'winner_close_prob', 'margin_pct'])
C['t'] = C.t.astype('datetime64[ns, UTC]').astype('int64') // 10**9; IX = defaultdict(list)
for r in C.itertuples():
    a, b = z(r.winner_name), z(r.loser_name)
    if len(a) > 1 and len(b) > 1:
        for wa in a[:-1]:
            for wb in b[:-1]: IX[frozenset((wa, wb))].append(r)
B = Libro(); chk = Counter(); GR = lambda n: 'principal' if n in ('atp', 'wta', 'gs_m', 'gs_f') else 'menor' if n in ('challenger', 'wta125') or 'clasif' in n else 'itf'
for e in R:
    if not e.get('X') or (e['gana'] is None and not e['nulo']): continue
    ops = e['ml']['ops']; k, ini = e['id'], e['ini']; paga = lambda l: .5 if e['nulo'] else float(e['gana'] == l); g = GR(e['niv']); sx = 'F' if e['sexo'] == 'F' else 'M'
    # V3
    q30 = ultimo(ops, -30, 180, 0)
    if q30 is not None and .05 < q30 < .95:
        for H in (24, 12, 6, 2):
            q0 = ultimo(ops, -60 * H, 360, 0)
            if q0 is None: continue
            d = q30 - q0; s_ = 0 if d > 0 else 1
            for u in (.03, .06, .10):
                if abs(d) < u: continue
                for l, nom in ((s_, 'seguir'), (1 - s_, 'en contra')):
                    c = compra(ops, l, -29.8, -1)
                    if c: B.pon('V3 movimiento de Polymarket', f'−{H} h ≥{u:.2f} {nom}', ini, k, c[1], paga(l)); B.pon('V3 movimiento de Polymarket', f'−{H} h ≥{u:.2f} {nom} [{g}]', ini, k, c[1], paga(l))
    if g != 'principal' or e['gana'] is None: continue
    p = [z(x) for x in e['jug']]; hit = None
    for wa in p[0][1:] or p[0]:
        for wb in p[1][1:] or p[1]:
            for r in IX.get(frozenset((wa, wb)), []):
                if abs(r.t - ini) < 30 * 3600: hit = (r, 0 if wa in z(r.winner_name)[:-1] else 1)
    if not hit: chk['sin cruce'] += 1; continue
    r, w = hit; chk['cruzados'] += 1
    if w != e['gana']: chk['ganador distinto'] += 1; continue
    cl = [r.winner_close_prob, 1 - r.winner_close_prob]; op = [r.winner_open_prob, 1 - r.winner_open_prob]; be = [r.winner_best_close_odds, r.loser_best_close_odds]
    if w == 1: cl, op, be = cl[::-1], op[::-1], be[::-1]
    M = 1 + r.margin_pct / 100; q10 = ultimo(ops, -10, 240, 0)
    if q10 is not None and .04 < q10 < .96:
        for l, q in ((0, q10), (1, 1 - q10)):
            for nom, cu in (('casa media', 1 / (cl[l] * M)), ('mejor cuota', be[l]), ('mejor cuota con tope +4 % sobre la justa', min(be[l], 1.04 / cl[l]))):
                if not cu or cu != cu: continue
                for u in (0., .02, .04, .07):
                    if q * cu - 1 >= u: B.pon('V1 Polymarket manda, se apuesta en la casa', f'{nom} valor ≥{u:.2f}', ini, k, 1 / cu, paga(l), 1 / cu); B.pon('V1 Polymarket manda, se apuesta en la casa', f'{nom} valor ≥{u:.2f} [{sx}]', ini, k, 1 / cu, paga(l), 1 / cu)
        for u in (.02, .04):
            for l, q in ((0, q10), (1, 1 - q10)):
                if q - cl[l] >= u:
                    for l2, nom in ((l, 'con Polymarket'), (1 - l, 'con las casas')):
                        c = compra(ops, l2, -9.8, 5)
                        if c: B.pon('V4 desacuerdo', f'≥{u:.2f} → {nom}', ini, k, c[1], paga(l2))
    d = cl[0] - op[0]; s_ = 0 if d > 0 else 1
    for u in (.02, .04, .07):
        if abs(d) < u: continue
        for l, nom in ((s_, 'seguir'), (1 - s_, 'en contra')):
            c = compra(ops, l, -2, 5)
            if c: B.pon('V2 línea de las casas → Polymarket', f'≥{u:.2f} {nom}', ini, k, c[1], paga(l)); B.pon('V2 línea de las casas → Polymarket', f'≥{u:.2f} {nom} [{sx}]', ini, k, c[1], paga(l))
P(dict(chk)); r = B.examen(P, nmin=(60, 40, 40), ver_ciego=CIEGO or False); pickle.dump(r, open(sys.argv[3] + '.pkl', 'wb'))
