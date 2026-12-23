"""Golf (Kalshi, operaciones reales 2026): cara a cara y 3 bolas por ronda, golpes de la ronda (más/menos) y corte, con factores previos:
hora de salida, descanso entre R1 y R2, longitud del campo, césped del green, viento previsto y un modelo de nivel. Olas de viento sobre
top-N/líder y forma de la ronda anterior en el cara a cara ya estaban probadas y no se repiten.
Precio: última operación real antes de la salida (−10 min, ventana 36 h) llevada a precio de compra (+1 c si la tomó el otro lado) + 0,07·p(1−p).
Uso: python3 -I golf_ind.py <dir golf-olas-datos> [salida.json]"""
import sys, os, json, gzip, glob, math, re, unicodedata, collections
A = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [A, os.path.join(A, '..', 'golf_olas')]
from base_golf import cargar_torneos, Nivel, ts, media, cargar_viento, media_ventana
from comun import Estudio, cortes
DIR = sys.argv[1]
CESPED = {'P': '4 9 10 12 13 769 91 294 74', 'A': '21 28 33 38 262 41 10718 10933 10885 65 29 11309 89 11308 10591 64 51 10887 11307 11274 784 11099 3077 3024 11310 11328 10934 10882 11357',
          'B': '19 324 16 10884 11094 11296 18 57 10586 10694 2 1 197 786 368 22 11273 32 11109 3150 338 10881 11163 11284 10697 10935 776 83 3 94 10925 8', 'L': '10906 10930 92 225'}
CESPED = {i: g for g, s in CESPED.items() for i in s.split()}


def norm(s):
    s = unicodedata.normalize('NFKD', (s or '').replace('ø', 'o').replace('Ø', 'O')).encode('ascii', 'ignore').decode().lower()
    return ' '.join(w for w in re.sub(r'[^a-z ]', ' ', s.replace("'", '')).split() if w not in ('jr', 'sr', 'iii', 'ii'))


# ---------- torneos: nivel previo, ajuste a longitud y césped (solo pasado)
evs = cargar_torneos(DIR)
def largo(c): return c['yardas'] + 250 * (72 - (c['par'] or 72)) if c.get('yardas') else None   # longitud equivalente a par 72
_l = sorted(x for x in (largo(c) for e in evs for c in e['cursos']) if x); CORTO, LARGO = _l[len(_l) // 3], _l[2 * len(_l) // 3]   # terciles de los campos
print('campo corto <', CORTO, '· largo ≥', LARGO); niv = Nivel(); H = collections.defaultdict(list); T = {}
for e in evs:
    cur = {str(c['id']): c for c in e['cursos']}; filas = []; tees = {}
    for j in e['jug']:
        for r in j[4] or []:
            per, val, tee, st, cid, grp, hoy = (r + [None] * 7)[:7]
            if per is None or per > 4: continue
            if tee: tees[(j[0], per)] = ts(tee)
            if val is None or not (hoy == 18 or (e['tour'] != 'pga' and 55 <= val <= 95)): continue
            filas.append((j[0], per, float(val), str(cid)))
    base = collections.defaultdict(list)
    for p, per, v, c in filas: base[(per, c)].append(v)
    base = {k: media(v) for k, v in base.items() if len(v) >= 10}
    I = dict(id=e['id'], tour=e['tour'], t0=e['t0'], t1=(ts(e.get('fin')) or e['t0'] + 4 * 86400), nombre=norm(e['nombre']), jug={}, niv={}, nr={}, L={}, G={}, tee=tees, val={(p, r): v for p, r, v, c in filas},
             res={}, campo={}, e=e, cur=cur, cid=next(iter(cur), None))
    c0 = cur.get(I['cid']); I['largo'] = largo(c0) if c0 else None; I['cesped'] = CESPED.get(I['cid'])
    for j in e['jug']:
        p = j[0]; I['jug'][norm(j[1])] = p; I['niv'][p], I['nr'][p] = niv.valor(p, e['t0'])
        h = [x for x in H[p] if x[0] < e['t0']]
        la = [r for t, r, l, g in h if l and l >= LARGO]; co = [r for t, r, l, g in h if l and l < CORTO]
        I['L'][p] = (sum(co) / (len(co) + 20) - sum(la) / (len(la) + 20)) if len(la) >= 12 and len(co) >= 12 else None   # >0 = rinde mejor en campo largo (golpes)
        if I['cesped']:
            m = [r for t, r, l, g in h if g == I['cesped']]; o = [r for t, r, l, g in h if g and g != I['cesped']]
            I['G'][p] = (sum(o) / (len(o) + 20) - sum(m) / (len(m) + 20)) if len(m) >= 12 and len(o) >= 12 else None   # >0 = mejor en este césped
    for p, per, v, c in filas:
        if (per, c) in base:
            r = v - base[(per, c)]; I['res'][(p, per)] = r; niv.anadir(p, e['t0'] + per * 86400, r)
            H[p].append((e['t0'] + per * 86400, r - I['niv'].get(p, 0), largo(cur[c]) if c in cur else None, CESPED.get(c)))
    T[e['id']] = I
TT = sorted(T.values(), key=lambda i: i['t0'])


def pid(I, n):
    n = norm(n); d = I['jug']
    if n in d: return d[n]
    a = n.split()
    c = [v for k, v in d.items() if k and a and k.split()[-1] == a[-1] and k[0] == a[0][0]]
    return c[0] if len(set(c)) == 1 else None


def torneo(t, nombres, tour):
    for I in TT:
        if I['tour'] == tour and I['t0'] - 2 * 86400 <= t <= I['t1'] + 3 * 86400:
            q = [pid(I, n) for n in nombres]
            if all(q): return I, q
    return None, None


def precio(tr, t, si=True, h=36):
    b = None
    for x in tr:
        tt = ts(x[0])
        if tt is None or x[1] is None or not (t - h * 3600 <= tt < t): continue
        if b is None or tt > b[0]: b = (tt, x[1], x[3])
    if not b: return None
    p = b[1] / 100 if si else 1 - b[1] / 100
    p += 0.01 if b[2] != ('yes' if si else 'no') else 0
    return p if 0.05 <= p <= 0.95 else None


coste = lambda p: p + 0.07 * p * (1 - p)
D = lambda t: __import__('time').strftime('%F', __import__('time').gmtime(t))
leer = lambda s: [(f, json.load(gzip.open(f))) for f in sorted(glob.glob(f'{DIR}/kalshi2/{s}/*.gz'))]
ORD = {'1st': 1, '2nd': 2, '3rd': 3, '4th': 4}; SAL = []

# ---------- 1) duelos de ronda (cara a cara y 3 bolas)
P = []; falla = collections.Counter()
for serie, tour in (('KXPGAH2H', 'pga'), ('KXPGA3BALL', 'pga'), ('KXDPWTH2H', 'eur'), ('KXDPWT3BALL', 'eur')):
    for f, ms in leer(serie):
        tit = ms[0].get('title') or ''; m = re.search(r'the (\w+) round', tit); R = ORD.get(m.group(1)) if m else 0
        if 'BALL' in serie: ns = [re.match(r'Will (?:the )?(.+?) win the', x['title']) for x in ms]
        else: ns = [re.match(r'Will (?:the )?(.+?) beat ', x['title']) for x in ms]
        if not all(ns) or len(ms) not in (2, 3) or R is None: falla['título'] += 1; continue
        t = ts(ms[0].get('close_time')); I, q = torneo(t, [n.group(1) for n in ns], tour)
        if not I: falla['torneo ' + serie] += 1; continue
        te = [I['tee'].get((p, R or 1)) for p in q]
        if None in te: falla['salida'] += 1; continue
        t0 = min(te) - 600; L = []
        for x, p, tt in zip(ms, q, te):
            L.append(dict(p=p, pr=precio(x['trades'], t0), sv=float(x['settlement_value_dollars']), tee=tt, niv=I['niv'].get(p), nr=I['nr'].get(p), L=I['L'].get(p), G=I['G'].get(p),
                          desc=(tt - I['tee'][(p, 1)]) / 3600 if R == 2 and I['tee'].get((p, 1)) else None))
        P.append(dict(I=I, R=R, t=t0, f=D(t0), g=I['id'] + str(R), L=L, k=len(L), tour=tour, serie=serie))
print('duelos', len(P), 'con precio en todos los lados', sum(all(l['pr'] for l in d['L']) for d in P), dict(falla), collections.Counter((d['k'], d['R']) for d in P))
con = [d for d in P if any(l['pr'] for l in d['L'])]; c = cortes([d['f'] for d in con]); print('cortes', c, con and (min(d['f'] for d in con), max(d['f'] for d in con)))
E1 = Estudio('Golf duelos', c)
def ap(filtro, sel):
    """sel(lados) → índices que se compran"""
    o = []
    for d in con:
        if not filtro(d): continue
        for i in sel(d):
            l = d['L'][i]
            if l['pr']: o.append((d['f'], d['g'], coste(l['pr']), l['sv']))
    return o
sig = lambda x: 1 if x > 0 else -1
for k, nom in ((2, 'cara a cara'), (3, '3 bolas')):
    for a, b in ((.05, .25), (.25, .4), (.4, .5), (.5, .6), (.6, .8)): E1.anadir(f'G5 tramo de precio {nom}', f'{a}-{b}', ap(lambda d: d['k'] == k, lambda d: [i for i, l in enumerate(d['L']) if l['pr'] and a <= l['pr'] < b]))
def dif(d, clave):   # índice con mayor valor y ventaja sobre el resto
    v = [l[clave] for l in d['L']]
    if None in v: return None, 0
    i = max(range(len(v)), key=lambda j: v[j]); return i, v[i] - max(v[j] for j in range(len(v)) if j != i)
def par(E, fam, et, clave, u, filtro=lambda d: True):
    def s(d):
        i, x = dif(d, clave); return [i] if i is not None and x >= u else []
    def o(d):
        i, x = dif(d, clave); return [j for j in range(d['k']) if j != i] if i is not None and x >= u else []
    E.anadir(fam, et + ' → a favor', ap(filtro, s)); E.anadir(fam, et + ' → en contra', ap(filtro, o))
for h in (1, 2, 3): par(E1, 'G2 hora de salida (sale más tarde)', f'≥{h} h después, ronda', 'tee', h * 3600, lambda d: d['R'] > 0)
for h in (1, 3): par(E1, 'G2 descanso R1→R2 (más horas)', f'≥{h} h más', 'desc', h, lambda d: d['R'] == 2)
for d in con:
    for l in d['L']: l['Ls'] = l['L']; l['Lc'] = -l['L'] if l['L'] is not None else None
for u in (.2, .4, .7): par(E1, 'G3 campo largo (tercil)', f'encaje ≥{u} golpes', 'Ls', u, lambda d: (d['I']['largo'] or 0) >= LARGO); par(E1, 'G3 campo corto (tercil)', f'encaje ≥{u} golpes', 'Lc', u, lambda d: 0 < (d['I']['largo'] or 0) < CORTO)
for u in (.2, .4, .7): par(E1, 'G4 césped del green', f'encaje ≥{u} golpes', 'G', u)
# modelo de nivel: P(ganar) con nivel previo; desviación de una ronda 2,75
def pm(d):
    v = [l['niv'] for l in d['L']]
    if None in v or min(l['nr'] for l in d['L']) < 20: return None
    n = d['k']; s = 2.75 * (1 if d['R'] else 2); mu = [-x * (1 if d['R'] else 4) for x in v]; tot = []; paso = .25; X = [i * paso for i in range(-60, 61)]
    F = lambda z: .5 * math.erfc(-z / math.sqrt(2)); f_ = lambda z: math.exp(-z * z / 2) / math.sqrt(2 * math.pi)
    for i in range(n): tot.append(sum(f_((x * s / 2.75 - mu[i]) / s) / s * paso * s / 2.75 * math.prod(F((x * s / 2.75 - mu[j]) / s) for j in range(n) if j != i) for x in X))
    return tot
for d in con: d['pm'] = pm(d)
for u in (.03, .05, .08, .12):
    for k, nom in ((2, 'cara a cara'), (3, '3 bolas')): E1.anadir('G7 modelo de nivel ' + nom, f'ventaja ≥{u}', ap(lambda d: d['k'] == k and d['pm'], lambda d: [i for i, l in enumerate(d['L']) if l['pr'] and d['pm'][i] - coste(l['pr']) >= u]))
SAL += [E1.cerrar(True, sys.argv[2] + '1.json' if len(sys.argv) > 2 else None)]

# ---------- 2) golpes de la ronda (más/menos) con viento previsto y hora de salida
Q = []; falla = collections.Counter(); VI = {}
for f, ms in leer('KXPGAROUNDSCORE'):
    for x in ms:
        m = re.match(r'Will (.+?) shoot under ([\d.]+) in Round (\d)', x['title'])
        if not m: falla['título'] += 1; continue
        R = int(m.group(3)); I, q = torneo(ts(x['close_time']), [m.group(1)], 'pga')
        if not I: falla['torneo'] += 1; continue
        te = I['tee'].get((q[0], R))
        if not te: falla['salida'] += 1; continue
        if I['id'] not in VI: VI[I['id']] = cargar_viento(DIR, I['e'], I['cid'])
        v = VI[I['id']]; w = media_ventana(v['pr_v1'], te) if v and 'pr_v1' in v else None
        manana = sum(1 for (p, r), t in I['tee'].items() if r == R and t and t < te) / max(1, sum(r == R for (p, r) in I['tee']))
        Q.append(dict(f=D(te), g=I['id'] + str(R), R=R, w=w, orden=manana, si=precio(x['trades'], te - 600), no=precio(x['trades'], te - 600, False), sv=float(x['settlement_value_dollars']), l=float(m.group(2)), par=(I['cur'].get(I['cid']) or {}).get('par'), v=I['val'].get((q[0], R))))
Q = [x for x in Q if x['si'] or x['no']]; c = cortes([x['f'] for x in Q]); print('\ngolpes de ronda con precio', len(Q), 'rondas', len({x['g'] for x in Q}), 'con viento', sum(x['w'] is not None for x in Q), dict(falla), 'cortes', c)
mal = [x for x in Q if x['v'] and x['sv'] in (0, 1) and (x['v'] < x['l']) != (x['sv'] == 1)]; print('descuadres ESPN-Kalshi', len(mal), 'de', sum(1 for x in Q if x['v']))
E2 = Estudio('Golf golpes de ronda', c)
def dos(E, fam, et, fil):
    E.anadir(fam, et + ' → por debajo (Sí)', [(x['f'], x['g'], coste(x['si']), x['sv']) for x in Q if x['si'] and fil(x)]); E.anadir(fam, et + ' → por encima (No)', [(x['f'], x['g'], coste(x['no']), 1 - x['sv']) for x in Q if x['no'] and fil(x)])
dos(E2, 'G5 base', 'todos', lambda x: True)
for a, b in ((.05, .3), (.3, .45), (.45, .55), (.55, .7), (.7, .95)): dos(E2, 'G5 tramo', f'P(debajo) {a}-{b}', lambda x: a <= (x['si'] or 1 - x['no']) < b)
for u in (8, 10, 12, 14): dos(E2, 'G8 viento previsto alto', f'≥{u} mph', lambda x: x['w'] is not None and x['w'] >= u)
for u in (5, 7): dos(E2, 'G8 viento previsto bajo', f'<{u} mph', lambda x: x['w'] is not None and x['w'] < u)
dos(E2, 'G2 hora de salida', 'primer tercio', lambda x: x['orden'] < .33); dos(E2, 'G2 hora de salida', 'último tercio', lambda x: x['orden'] > .67)
SAL += [E2.cerrar(True, sys.argv[2] + '2.json' if len(sys.argv) > 2 else None)]

# ---------- 3) corte
Q = []; falla = collections.Counter()
for serie, tour in (('KXPGAMAKECUT', 'pga'), ('KXDPWORLDTOURMAKECUT', 'eur')):
    for f, ms in leer(serie):
        for x in ms:
            m = re.search(r'Will (.+?) make the cut', x['title'] or ''); n = m.group(1) if m else x.get('yes_sub_title')
            I, q = torneo(ts(x['close_time']), [n], tour)
            if not I: falla['torneo ' + tour] += 1; continue
            t1, t2 = I['tee'].get((q[0], 1)), I['tee'].get((q[0], 2))
            if not t1: falla['salida'] += 1; continue
            r1 = sorted(t for (p, r), t in I['tee'].items() if r == 1 and t); ini = r1[0] - 600
            o1 = sum(t < t1 for t in r1) / len(r1)
            Q.append(dict(f=D(t1), g=I['id'], tour=tour, o1=o1, si=precio(x['trades'], ini, True, 72), no=precio(x['trades'], ini, False, 72), sv=float(x['settlement_value_dollars']), L=I['L'].get(q[0]), lg=I['largo'], G=I['G'].get(q[0]),
                          si2=precio(x['trades'], (t2 or 0) - 600, True, 14), no2=precio(x['trades'], (t2 or 0) - 600, False, 14), d1=(I['res'][(q[0], 1)] - I['niv'][q[0]]) if (q[0], 1) in I['res'] else None, desc=(t2 - t1) / 3600 if t2 else None))
c = cortes([x['f'] for x in Q if x['si'] or x['no'] or x['si2']]); print('\ncorte: mercados', len(Q), 'con precio previo', sum(bool(x['si'] or x['no']) for x in Q), 'entre R1 y R2', sum(bool(x['si2'] or x['no2']) for x in Q), 'torneos', len({x['g'] for x in Q}), dict(falla), c)
E3 = Estudio('Golf corte', c)
def dosc(fam, et, fil, s='si', n='no'):
    E3.anadir(fam, et + ' → pasa', [(x['f'], x['g'], coste(x[s]), x['sv']) for x in Q if x[s] and fil(x)]); E3.anadir(fam, et + ' → no pasa', [(x['f'], x['g'], coste(x[n]), 1 - x['sv']) for x in Q if x[n] and fil(x)])
for a, b in ((.05, .35), (.35, .5), (.5, .65), (.65, .8), (.8, .95)): dosc('G5 tramo previo', f'{a}-{b}', lambda x: a <= (x['si'] or 1 - x['no']) < b); dosc('G5 tramo entre R1 y R2', f'{a}-{b}', lambda x: a <= (x['si2'] or 1 - x['no2']) < b if x['si2'] or x['no2'] else False, 'si2', 'no2')
dosc('G1 turno', 'tarde-temprano', lambda x: x['o1'] >= .5); dosc('G1 turno', 'temprano-tarde', lambda x: x['o1'] < .5)
dosc('G1 turno entre R1 y R2', 'descanso corto <22 h', lambda x: x['desc'] and x['desc'] < 22, 'si2', 'no2'); dosc('G1 turno entre R1 y R2', 'descanso largo ≥26 h', lambda x: x['desc'] and x['desc'] >= 26, 'si2', 'no2')
for u in (.2, .5): dosc('G3 largo × jugador (corte)', f'campo largo y encaje ≥{u}', lambda x: x['L'] is not None and (x['lg'] or 0) >= LARGO and x['L'] >= u); dosc('G4 césped × jugador (corte)', f'encaje ≥{u}', lambda x: x['G'] is not None and x['G'] >= u); dosc('G4 césped × jugador (corte)', f'desencaje ≥{u}', lambda x: x['G'] is not None and x['G'] <= -u)
for u in (2, 3.5): dosc('G6 R1 lejos de su nivel (corte)', f'R1 ≥{u} golpes peor', lambda x: x['d1'] is not None and x['d1'] >= u, 'si2', 'no2'); dosc('G6 R1 lejos de su nivel (corte)', f'R1 ≥{u} golpes mejor', lambda x: x['d1'] is not None and x['d1'] <= -u, 'si2', 'no2')
SAL += [E3.cerrar(True, sys.argv[2] + '3.json' if len(sys.argv) > 2 else None)]
