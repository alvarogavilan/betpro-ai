"""Registro #54 (Data Golf): ¿pesa demasiado el mercado la ronda anterior? Cara a cara de 18 hoyos de Kalshi en R2-R4.
Para cada cara a cara A-B de la ronda R: forma = media, en las rondas ya jugadas del torneo, de (golpes − media de la ronda
en su campo − nivel previo del jugador). Nivel = residuos encogidos de los 730 días anteriores (solo pasado, base_golf.Nivel).
d = forma_A − forma_B (golpes por ronda; >0 = A viene jugando peor que su nivel en comparación con B).
Hipótesis «contra»: el mercado sobrerreacciona → comprar A cuando d ≥ u. «Sigue» (contraste): comprar B.
Precio: última operación real antes de la primera salida de la pareja en esa ronda (ESPN), convertida a precio de COMPRA
(+1 c si la tomó el «no»), ≥5 c y ≤95 c, más la comisión de Kalshi 0,07·p·(1−p). Liquidación oficial.
Fases por fecha de la ronda: ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 %.
Uso: python3 -I golf_forma.py <dir golf-olas-datos (hist, kalshi2)>"""
import sys, os, json, gzip, glob, math, re, unicodedata
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'golf_olas'))
from base_golf import cargar_torneos, Nivel, ts, media
DIR = sys.argv[1]


def norm(s):
    s = unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower()
    return ' '.join(w for w in re.sub(r'[^a-z ]', ' ', s).split() if w not in ('jr', 'sr', 'iii', 'ii'))


# ---- rondas, residuos y nivel (solo pasado)
evs = cargar_torneos(DIR); niv = Nivel()
T = {}   # ev -> dict(nombre, t0, t1, jug{normnombre: pid}, res{(pid, r): residuo − nivel}, tee{(pid, r): ts})
for e in evs:
    filas = []
    for j in e['jug']:
        pid, nom = j[0], j[1]
        for r in j[4] or []:
            per, val, tee, st, cid, grp, hoy = (r + [None] * 7)[:7]
            if per is None or val is None or per > 4: continue
            if not (hoy == 18 or (e['tour'] != 'pga' and 55 <= val <= 95)): continue
            filas.append((pid, nom, per, float(val), str(cid), ts(tee)))
    if not filas: continue
    base = {}
    for (pid, nom, per, val, cid, t) in filas: base.setdefault((per, cid), []).append(val)
    base = {k: media(v) for k, v in base.items() if len(v) >= 10}
    nv = {}
    info = dict(nombre=norm(e['nombre']), t0=e['t0'], t1=ts(e.get('fin')) or e['t0'] + 4 * 86400, jug={}, res={}, tee={})
    for (pid, nom, per, val, cid, t) in filas:
        if (per, cid) not in base: continue
        if pid not in nv: nv[pid] = niv.valor(pid, e['t0'])[0]
        info['res'][(pid, per)] = val - base[(per, cid)] - nv[pid]; info['tee'][(pid, per)] = t; info['jug'][norm(nom)] = pid
    for (pid, nom, per, val, cid, t) in filas:
        if (per, cid) in base: niv.anadir(pid, e['t0'] + per * 86400, val - base[(per, cid)])
    T[e['id']] = info
print('torneos con rondas', len(T))

ORD = {'1st': 1, '2nd': 2, '3rd': 3, '4th': 4, 'first': 1, 'second': 2, 'third': 3, 'final': 4, 'fourth': 4}
NOISE = {'round', 'will', 'beat', 'the', 'championship', 'open', 'presented', 'golf', 'tournament', 'classic', 'invitational', 'of', 'in', 'at'}


def evento(t, titulo):
    """torneo en fechas cuyo campo incluye a los dos jugadores del cara a cara (si hay varios, el de más palabras en común)."""
    mm = re.match(r'Will (.+?) beat (.+?) in the', titulo or '')
    if not mm: return None
    cands = []
    for k, v in T.items():
        if not (v['t0'] - 2 * 86400 <= t <= v['t1'] + 3 * 86400): continue
        if pid_de(k, mm.group(1)) and pid_de(k, mm.group(2)):
            cands.append((len(set(norm(titulo).split()) & set(v['nombre'].split())), k))
    return max(cands)[1] if cands else None


def pid_de(ev, nombre):
    d = T[ev]['jug']; n = norm(nombre)
    if n in d: return d[n]
    c = [v for k, v in d.items() if k.split() and n.split() and k.split()[-1] == n.split()[-1] and k[0] == n[0]]
    return c[0] if len(c) == 1 else None


B = []
sinev = sinj = sinp = 0
for fz in glob.glob(os.path.join(DIR, 'kalshi2', '*H2H', '*.json.gz')):
    ms = json.load(gzip.open(fz))
    if len(ms) != 2: continue
    tit = ms[0].get('title') or ''
    m = re.search(r'in the (\w+) round', tit, re.I)
    if not m: continue
    R = ORD.get(m.group(1).lower())
    if not R or R < 2: continue
    tocc = ts(ms[0].get('occurrence_datetime') or ms[0].get('close_time'))
    ev = evento(tocc, tit)
    if not ev: sinev += 1; continue
    lados = []
    for mk in ms:
        mm = re.match(r'Will (.+?) beat (.+?) in the', mk.get('title') or '')
        if not mm: break
        pa = pid_de(ev, mm.group(1)); pb = pid_de(ev, mm.group(2))
        sv = mk.get('settlement_value_dollars')
        lados.append(dict(pa=pa, pb=pb, sv=float(sv) if sv is not None else None, tr=mk.get('trades') or []))
    if len(lados) != 2 or None in (lados[0]['pa'], lados[0]['pb']): sinj += 1; continue
    I = T[ev]
    fa = [I['res'][(lados[0]['pa'], r)] for r in range(1, R) if (lados[0]['pa'], r) in I['res']]
    fb = [I['res'][(lados[0]['pb'], r)] for r in range(1, R) if (lados[0]['pb'], r) in I['res']]
    if len(fa) != R - 1 or len(fb) != R - 1: sinj += 1; continue
    tees = [I['tee'].get((lados[0]['pa'], R)), I['tee'].get((lados[0]['pb'], R))]
    tees = [x for x in tees if x]
    t_ap = (min(tees) if tees else tocc) - 600
    d = media(fa) - media(fb); dl = fa[-1] - fb[-1]
    prc = []
    for L in lados:
        best = None
        for tr in L['tr']:
            tt = ts(tr[0]) if isinstance(tr, list) else ts(tr.get('created_time'))
            p = (tr[1] if isinstance(tr, list) else None)
            lado = (tr[3] if isinstance(tr, list) else tr.get('taker_side'))
            if tt is None or p is None or tt >= t_ap or tt < t_ap - 36 * 3600: continue
            if best is None or tt > best[0]: best = (tt, (float(p) + (1.0 if lado == 'no' else 0.0)) / 100)
        prc.append(best[1] if best else None)
    if None in prc or lados[0]['sv'] is None: sinp += 1; continue
    B.append(dict(t=t_ap, R=R, d=d, dl=dl, p=prc, sv=[lados[0]['sv'], lados[1]['sv']]))
print(f'cara a cara R2-R4 con precio: {len(B)} (sin torneo {sinev}, sin jugadores/rondas {sinj}, sin precio {sinp})')
B.sort(key=lambda x: x['t'])
n = len(B); c1, c2 = B[n // 2]['t'], B[3 * n // 4]['t']
for b in B: b['f'] = 'E' if b['t'] < c1 else 'L' if b['t'] < c2 else 'C'


def roi(b, i):
    p = b['p'][i]
    if not (0.05 <= p <= 0.95): return None
    c = p + 0.07 * p * (1 - p); return (b['sv'][i] - c) / c


def zr(x):
    k = len(x)
    if k < 30: return k, float('nan'), 0.
    mu = sum(x) / k; sd = (sum((v - mu) ** 2 for v in x) / (k - 1)) ** .5; return k, 100 * mu, mu / sd * math.sqrt(k) if sd else 0.


t = lambda r: f'{r[1]:+6.1f}% n{r[0]:4d} z{r[2]:+.2f}'
# calibración: precio medio del peor (A = mayor forma) frente a su tasa real
print('\nCalibración (todo): jugador que viene PEOR que su nivel frente al rival, por tramos de d')
for a, b_ in ((0, 1), (1, 2), (2, 3), (3, 99)):
    xs = [(b['p'][0] if b['d'] >= 0 else b['p'][1], b['sv'][0] if b['d'] >= 0 else b['sv'][1]) for b in B if a <= abs(b['d']) < b_]
    if xs: print(f'   |d| {a}-{b_}: n {len(xs)} · precio medio {sum(x[0] for x in xs) / len(xs):.3f} · gana {sum(x[1] for x in xs) / len(xs):.3f}')
FAM = PAS = 0; APR = []
for nombre, clave, lado in (('contra: comprar al que viene peor (media de rondas)', 'd', 'peor'), ('sigue: comprar al que viene mejor (media)', 'd', 'mejor'),
                            ('contra: comprar al que viene peor (solo última ronda)', 'dl', 'peor'), ('sigue: al que viene mejor (última ronda)', 'dl', 'mejor')):
    FAM += 1; res = []
    for u in (1, 2, 3, 4):
        Bk = {'E': [], 'L': [], 'C': []}
        for b in B:
            if abs(b[clave]) < u: continue
            i_peor = 0 if b[clave] > 0 else 1; i = i_peor if lado == 'peor' else 1 - i_peor
            r = roi(b, i)
            if r is not None: Bk[b['f']].append(r)
        res.append((f'|{clave}| ≥{u}', zr(Bk['E']), zr(Bk['L']), zr(Bk['C'])))
    print(f'\n== {nombre}')
    for et, e, l, c in res: print(f'   {et:10s} ENTRENO {t(e)} | ELEGIR {t(l)} | CIEGO {t(c)}')
    ok = [x for x in res if x[1][2] > 1 and x[2][2] > 1]
    if ok:
        PAS += 1; et, e, l, c = max(ok, key=lambda x: x[2][2]); a = c[1] > 0 and c[2] > 1.65 and c[0] >= 80
        print(('   ✅ APRUEBA ' if a else '   ✗ elegida, falla a ciegas ') + f'«{et}» CIEGO {t(c)}')
        if a: APR.append((nombre, et, round(c[1], 1), c[0]))
    else: print('   → ninguna pasa ENTRENO+ELEGIR')
print(f'\nRESUMEN: {FAM} familias, {FAM * 4} variantes · pasan ENTRENO+ELEGIR {PAS} · aprueban {len(APR)}: {APR or "ninguna"}')
