"""Tenis en directo · E dobles, H juegos e I 2.º set con el libro por minuto de Kalshi (oferta real un minuto después + comisión).
Uso: python3 -I kalshi_vivo.py <dir.pkl> <repo> <dir_kalshi_lista> <dir_tv> <salida.txt> [ciego]"""
import sys, os, re, gzip, json, pickle, math
AQ = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [os.path.join(AQ, '..', 'tenis_fondo')]
import numpy as np, pandas as pd
from collections import defaultdict, Counter
import motor
from motor import Libro, T
from base_nombres import casa
DIR, REPO, KL, TV, OUT = sys.argv[1:6]; CIEGO = len(sys.argv) > 6 and sys.argv[6] == 'ciego'; LOG = open(OUT, 'w'); PEOR = float(os.environ.get('PEOR', '0')); ESPERA = float(os.environ.get('ESPERA', '1'))
def P(*a): s = ' '.join(map(str, a)); print(s, flush=True); LOG.write(s + '\n')
lg = lambda p: math.log(min(max(p, .01), .99) / (1 - min(max(p, .01), .99)))
MK = {}
for l in gzip.open(f'{KL}/kalshi_mercados.jsonl.gz', 'rt'):
    m = json.loads(l)
    if re.search('DOUBLES|TOTAL|SETWINNER', m['serie']): MK[m['ticker']] = m
def lee(f):
    if not os.path.exists(f): P('falta', f); return
    try:
        for l in gzip.open(f, 'rt'):
            x = json.loads(l); m = MK.get(x['t'])
            if not m or not x.get('m1'): continue
            v = np.array([[r[0], np.nan if r[1] is None else r[1], np.nan if r[2] is None else r[2]] for r in x['m1']], float); v = v[(v[:, 1] == v[:, 1]) & (v[:, 2] == v[:, 2])]
            if len(v) >= 3: yield m, x['i'], v
    except EOFError: P('fichero cortado', f)
def libro(v, t):
    """primera vela cerrada en t o después (minutos desde el inicio), a ≤ 10 min: (demanda, oferta) con diferencial ≤ 6 c"""
    i = v[:, 0].searchsorted(t - 1e-6)
    if i >= len(v) or v[i, 0] - t > 10 and not (i and (v[i, 1:] == v[i - 1, 1:]).all()): return None
    b, a = v[i, 1], v[i, 2]; return (b, a) if 0 < b < a < 1 and a - b <= .0601 else None
def medio(v, t, atras=30):
    i = v[:, 0].searchsorted(t, 'right') - 1
    if i < 0 or t - v[i, 0] > atras: return None
    b, a = v[i, 1], v[i, 2]; return (a + b) / 2 if a - b <= .1 and a > 0 else None
def previo(v):
    w = v[(v[:, 0] <= 5) & (v[:, 2] - v[:, 1] <= .1001) & (v[:, 1] > 0)]; return float(w[-1, 1] + w[-1, 2]) / 2 if len(w) else None
DET = defaultdict(list)
def pon(B, fam, var, ini, clave, tor, p, y):
    p = min(p * (1 + PEOR), .99)
    if not .02 <= p <= .98: return
    n = len(B.P[(fam, var)]); B.pon(fam, var, ini, clave, p, y, p + .07 * p * (1 - p))
    if len(B.P[(fam, var)]) > n: DET[(fam, var)].append((ini, tor, p, y, clave))
# ================= E dobles
Dd = sorted(lee(f'{TV}/tv__kalshi_dobles.jsonl.gz') or [], key=lambda x: x[1])
if Dd:
    f0 = motor.fase; q1, q2 = Dd[len(Dd) // 2][1], Dd[3 * len(Dd) // 4][1]; motor.fase = lambda t: 'E' if t < q1 else 'L' if t < q2 else 'C'
    P('Dobles', len(Dd), Counter(m['serie'] for m, _, _ in Dd), 'cortes', pd.Timestamp(q1, unit='s'), pd.Timestamp(q2, unit='s')); B = Libro(); CO = (.1, .35, .5, .65, .8, .95)
    for m, ini, v in Dd:
        p0 = previo(v)
        if p0 is None or max(p0, 1 - p0) < .6: continue
        f = 0 if p0 >= .5 else 1; y = float(m['result'] == 'yes'); ci = 'ITF hombres' if m['serie'] == 'KXITFDOUBLES' else 'ITF mujeres' if m['serie'] == 'KXITFWDOUBLES' else 'ATP, WTA y Challenger'
        def par(t, fam, var):
            r = libro(v, t + ESPERA)
            if r is None: return
            for l, nom in ((f, 'favorito'), (1 - f, 'no favorito')): pon(B, fam, f'{var} → {nom}', ini, m['event_ticker'], ci, r[1] if l == 0 else 1 - r[0], y if l == 0 else 1 - y)
        for t in (45, 60, 75, 90):
            x = medio(v, t, 10)
            if x is None: continue
            x = x if f == 0 else 1 - x; b = next((f'{a:.2f}-{c:.2f}' for a, c in zip(CO, CO[1:]) if a <= x < c), None)
            if b: par(t, 'E1 dobles mapa', f'min {t} ahora {b}')
            if t >= 60 and .35 <= x <= .65: par(t, 'E2 dobles igualado', ci); par(t, 'E2 dobles igualado', 'todos')
        w = np.nonzero((v[:, 0] >= 5) & (v[:, 0] <= 45))[0]; z = (v[w, 1] + v[w, 2]) / 2; z = z if f == 0 else 1 - z; k = np.nonzero((z >= .2) & (z <= .4))[0]
        if len(k): par(v[w[k[0]], 0], 'E3 dobles, el favorito cae', '0,20-0,40 antes del min 45')
    FE = B.examen(P, nmin=(60, 40, 100), ver_ciego=CIEGO); motor.fase = f0
# ================= modelo de juegos que faltan (2025)
cu = pd.read_parquet(f'{REPO}/biblioteca_datos/tenis/cuotas_atp_wta_2025_2026.parquet'); cu['t'] = pd.to_datetime(cu.start_time_utc, utc=True).map(lambda x: x.timestamp()); E = []
juegos = lambda sc: [(int(a), int(b)) for a, b in re.findall(r'(\d+)-(\d+)', re.sub(r'\([^)]*\)', ' ', str(sc)))]
for r in cu.itertuples():
    s = juegos(r.score)
    if r.t >= T('2026-01-01') or r.best_of != 3 or len(s) not in (2, 3) or max(s[0]) < 6 or 'RET' in str(r.score).upper() or not 0 < (r.winner_close_prob or 0) < 1: continue
    k = 1 if s[0][0] > s[0][1] else -1; E.append((float('wta' in r.fichero), k * lg(r.winner_close_prob), abs(s[0][0] - s[0][1]), sum(a + b for a, b in s[1:]), sum(a + b for a, b in s)))
E = np.array(E); bg = np.linalg.lstsq(np.c_[np.ones(len(E)), E[:, 0], np.abs(E[:, 1])], E[:, 4], rcond=None)[0]
def pmas(F, lp, jg, k): w = np.exp(-((E[:, 1] - lp) / .4) ** 2 / 2 - ((E[:, 2] - jg) / 1.2) ** 2 / 2) * np.where(E[:, 0] == F, 1, .4); return float((w * (E[:, 3] > k)).sum() / w.sum())
O = [o for o in pickle.load(open(DIR, 'rb')) if not o['dobles']]; O.sort(key=lambda o: o['ini']); TM = defaultdict(list); COD = {}
for o in O:
    c = (re.sub(r'\s*Qualification\s*', '', o['torneo']), o['sexo']); v = [x for t, x in TM[c] if o['ini'] - 16 * 86400 < t and t + 5 * 3600 < o['ini']]; o['mj'] = (sum(v) / (len(v) + 10), len(v)); p = o['p0'] or o['pcierre']
    if o['sets'] and len(o['sets']) in (2, 3) and p and o['niv'] != 'gs_m': TM[c].append((o['ini'], sum(a + b for a, b in o['sets']) - float(np.dot(bg, [1, float(o['sexo'] == 'F'), abs(lg(p))]))))
    if o.get('cod') and o['t1']: COD[('F' if o['sexo'] == 'F' else 'M', o['cod'])] = o
tr = [o['mj'][0] for o in COD.values() if o['ini'] < motor.C1 and o['mj'][1] >= 5]; QJ = [float(np.quantile(tr, q)) for q in (1 / 3, 2 / 3)]
pr = [o['mem'][1 - o['t1'][1]][0] for o in COD.values() if o['ini'] < motor.C1 and o['mem'][1 - o['t1'][1]] and o['mem'][1 - o['t1'][1]][1] >= 10]; QR = float(np.quantile(pr, .8))
B = Libro(); chk = Counter(); LT = defaultdict(list)
sexo = lambda s: 'F' if 'WTA' in s or 'ITFW' in s else 'M'
# ================= H juegos
for m, ini, v in lee(f'{TV}/tv__kalshi_totales.jsonl.gz') or []: LT[(sexo(m['serie']), m['event_ticker'].split('-')[1])].append((m, ini, v))
BI, B = B, Libro(); f0 = motor.fase; hi = sorted(COD[k]['ini'] for k in LT if k in COD) or [0]; h1, h2 = hi[len(hi) // 2], hi[3 * len(hi) // 4]; motor.fase = lambda t: 'E' if t < h1 else 'L' if t < h2 else 'C'
QJ = [float(np.quantile([COD[k]['mj'][0] for k in LT if k in COD and COD[k]['ini'] < h1 and COD[k]['mj'][1] >= 5] or [0], q)) for q in (1 / 3, 2 / 3)]
for k, ms in LT.items():
    o = COD.get(k)
    if o is None or o['niv'] == 'gs_m' or not o['sets']: chk['H sin cruce'] += 1; continue
    p = o['p0'] or o['pcierre']; s = o['sets']; t1, w1 = o['t1']; ini = ms[0][1]; aj = (o['ini'] - ini) / 60; t = t1 + aj; chk['H cruzados'] += 1
    if (s[0][0] > s[0][1]) != (w1 == 0) or not p: continue
    g1 = sum(s[0]); lp = lg(p if w1 == 0 else 1 - p); jg = abs(s[0][0] - s[0][1]); F = float(o['sexo'] == 'F'); q = []
    def linea(t):
        c = [(abs((r[0] + r[1]) / 2 - .5), m, r) for m, _, v in ms for r in [libro(v, t + ESPERA)] if r]; return min(c, key=lambda x: x[0]) if c else None
    c = linea(t)
    if c:
        _, m, (b, a) = c; L = float(m['floor_strike']); y = float(m['result'] == 'yes'); q = pmas(F, lp, jg, L - g1); tor = o['torneo']; kk = o['id']
        for l, nom, pr_, qq, yy in ((0, 'más', a, q, y), (1, 'menos', 1 - b, 1 - q, 1 - y)):
            for u in (0, .03, .06):
                if qq - pr_ - .07 * pr_ * (1 - pr_) >= u: pon(B, 'H1 juegos, modelo', f'ventaja ≥{u:.2f} → {nom}', o['ini'], kk, tor, pr_, yy)
            if jg == 1: pon(B, 'H2 juegos por marcador', f'set 7-6 → {nom}', o['ini'], kk, tor, pr_, yy)
            if jg >= 5: pon(B, 'H2 juegos por marcador', f'set 6-0 o 6-1 → {nom}', o['ini'], kk, tor, pr_, yy)
            if o['mj'][1] >= 5 and ((l == 0 and o['mj'][0] >= QJ[1]) or (l == 1 and o['mj'][0] <= QJ[0])): pon(B, 'H3 memoria del torneo', f'{"alta" if l == 0 else "baja"} → {nom}', o['ini'], kk, tor, pr_, yy)
    if o['t2'] and o['t2'][1] != w1:
        c = linea(o['t2'][0] + aj)
        if c:
            _, m, (b, a) = c; y = float(m['result'] == 'yes'); pon(B, 'H4 juegos al 1-1', '→ más', o['ini'], o['id'], o['torneo'], a, y); pon(B, 'H4 juegos al 1-1', '→ menos', o['ini'], o['id'], o['torneo'], 1 - b, 1 - y)
P('Juegos: cortes', pd.Timestamp(h1, unit='s'), pd.Timestamp(h2, unit='s')); B.examen(P, nmin=(60, 40, 100), ver_ciego=CIEGO); motor.fase = f0; B = BI
# ================= I segundo set
vistos = set()
def sets2():
    for f in (f'{TV}/tv__kalshi_sets.jsonl.gz', f'{KL}/kalshi_velas.jsonl.gz'):
        for x in lee(f) or []:
            if 'SETWINNER' in x[0]['serie'] and x[0]['event_ticker'].endswith('-2') and x[0]['event_ticker'] not in vistos: vistos.add(x[0]['event_ticker']); yield x
for m, ini, v in sets2():
    o = COD.get((sexo(m['serie']), m['event_ticker'].split('-')[1]))
    if o is None: chk['I sin cruce'] += 1; continue
    od = casa([m['yes_sub_title'], ' '.join(o['jug'])], o['jug']); n = set(re.sub(r'[^a-z ]', ' ', m['yes_sub_title'].lower()).split()); z = [len(n & set(j.split())) for j in o['jug']]
    if z[0] == z[1]: chk['I nombre dudoso'] += 1; continue
    si = 0 if z[0] > z[1] else 1; t1, w1 = o['t1']; r = libro(v, t1 + (o['ini'] - ini) / 60 + ESPERA); chk['I cruzados'] += 1
    if r is None: chk['I sin libro'] += 1; continue
    y = float(m['result'] == 'yes'); pq = {si: (r[1], y), 1 - si: (1 - r[0], 1 - y)}; p = o['p0'] or o['pcierre']; s = o['sets']; sx = 'hombres' if o['sexo'] == 'M' else 'mujeres'; l1 = 1 - w1
    ap = lambda fam, var, l: pon(B, fam, var, o['ini'], o['id'], o['torneo'], *pq[l])
    ap('I 2.º set', 'ganador del 1.º → él', w1); ap('I 2.º set', 'ganador del 1.º → el rival', l1)
    if p and max(p, 1 - p) >= .55 and (p >= .5) == (l1 == 0):
        for q in ('todos', sx): ap('I 2.º set', f'favorito perdió el 1.º ({q}) → él', l1); ap('I 2.º set', f'favorito perdió el 1.º ({q}) → el rival', w1)
        if s and max(s[0]) == 7 and min(s[0]) == 6: ap('I 2.º set', 'favorito perdió el desempate → él', l1)
        if s and max(s[0]) == 6 and min(s[0]) <= 2: ap('I 2.º set', 'favorito perdió 0-6 a 2-6 → él', l1)
    if o['mem'][l1] and o['mem'][l1][1] >= 10 and o['mem'][l1][0] >= QR: ap('I 2.º set', 'quinto que más remonta → él', l1)
P(dict(chk)); FL = B.examen(P, nmin=(60, 40, 100), ver_ciego=CIEGO)
pickle.dump((FL, dict(DET)), open(OUT + '.pkl', 'wb'))
