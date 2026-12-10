"""Laboratorio de estados en directo: mercados de GOLES de Polymarket (fútbol) frente al marcador real y al modelo justo.
Entradas: totales_poly.jsonl.gz (descarga_totales.py, precio por minuto), espn_totales.jsonl.gz (espn_poly.py sobre ese
fichero), modelo_goles.json (modelo_goles.py), base_goles.jsonl.gz (cuotas previas de football-data por id de ESPN) y
empate_poly_todo.jsonl.gz (ganador local/visitante previo de Polymarket, para repartir λ entre los equipos).
Reglas contra sesgos (lecciones del empate en directo):
  · SIN filtro de volumen (el volumen de gamma incluye el directo).
  · Ninguna foto se descarta por lo que pasa DESPUÉS de ella. Solo se descartan fotos con un gol estimado en los 3 min
    ANTERIORES (marcador dudoso) y fotos sin precio con antigüedad ≤ 1 min.
  · Retraso real del saque: por partido, mediana del salto del precio de «Más de k+0,5» tras cada gol; en cada foto solo se usan
    los saltos de goles YA ocurridos (causal); 1ª y 2ª parte por separado; sin saltos, +3 min (mediana global).
  · Coste por acción = p + 0,01 + 0,05·p(1−p) (p = último precio/medio, no el de venta).
Familias = mercado × lado (más/menos) × ventana de 5 minutos de partido × marcador × filtro del modelo; una apuesta por partido y
familia (la primera foto de la ventana con ese marcador y precio). ENTRENO 50 % → ELEGIR 25 % (z > 1 en ambos) → CIEGO 25 %
(ROI > 0, z > 1,65, n ≥ 80; ROI > 30 % = sospechosa), en orden cronológico.
Uso: python3 -I analisis_totales.py <totales_poly.jsonl.gz> <espn_totales.jsonl.gz> <modelo_goles.json> <base_goles.jsonl.gz> <empate_poly_todo.jsonl.gz> [salida.json]"""
import sys, os, json, gzip, math, re, statistics, bisect, unicodedata, difflib
from collections import defaultdict, Counter
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import modelo_goles as MG  # noqa: E402

TOT, ESP, MOD, BASE, EMP = sys.argv[1:6]
SAL = sys.argv[6] if len(sys.argv) > 6 else None
OPS = sys.argv[7] if len(sys.argv) > 7 else None   # operaciones reales (descarga_trades.py)
PRECIO = os.environ.get('PRECIO', 'ops' if OPS else 'envolvente')   # ops | envolvente | ultimo
VENT_OP = float(os.environ.get('VENT_OP', '2'))   # la operación tiene que ser de los VENT_OP min anteriores a la foto
VIEJO = float(os.environ.get('VIEJO', '1')); VENTANA_GOL = float(os.environ.get('VENTANA_GOL', '3'))
coste = lambda p: p + 0.01 + 0.05 * p * (1 - p)
TOP = {'eng.1', 'esp.1', 'ger.1', 'ita.1', 'fra.1', 'uefa.champions', 'uefa.europa', 'uefa.europa.conf'}
mod = json.load(open(MOD))
TASA = mod.get('tasa_liga_actual', {})


def norm(x):
    x = unicodedata.normalize('NFKD', str(x)).encode('ascii', 'ignore').decode().lower()
    x = re.sub(r'\s*-\s*more markets.*$', '', x)
    return re.sub(r'[^a-z0-9]+', ' ', re.sub(r'\b(fc|cf|afc|sc|ac|cd|club|de|the)\b', ' ', x)).strip()


def sim(a, b):
    a, b = norm(a), norm(b)
    return 1.0 if a and (a == b or a in b or b in a) else difflib.SequenceMatcher(None, a, b).ratio()


# ---------------------------------------------------------------- previas
pre_fd = {}
for l in gzip.open(BASE, 'rt'):
    r = json.loads(l)
    if r.get('pre'): pre_fd[r['id']] = r['pre']
esp = {}
for l in gzip.open(ESP, 'rt'):
    r = json.loads(l)
    if r.get('ok'): esp[r['id']] = r
ml_poly = defaultdict(list)   # (fecha) -> [(inicio, titulo, {grupo: precio previo})]
for l in gzip.open(EMP, 'rt'):
    ev = json.loads(l); pr = {}
    for m in ev['mercados']:
        if not m.get('serie'): continue
        s = m['serie']; t = [x[0] for x in s]; k = bisect.bisect_right(t, -5) - 1
        if k < 0 or s[k][0] < -65: continue
        pr[(m['tipo'], m.get('grupo') or m.get('pregunta'))] = s[k][1]
    ml_poly[datetime.fromtimestamp(ev['inicio'], timezone.utc).strftime('%Y%m%d')].append((ev['inicio'], ev['titulo'], pr))
ops = {}
if OPS:
    for l in gzip.open(OPS, 'rt'):
        e = json.loads(l)
        for m in e['mercados']:
            d = {}
            for lado in 'ou':
                v = [x for x in m['ops'] if x[1] == lado and x[3] >= 1]   # al menos 1 acción
                d[lado] = ([x[0] for x in v], [x[2] for x in v])
            ops[str(m['id'])] = d
    print('operaciones reales: mercados', len(ops), flush=True)


def precio_op(mid, lado, t):
    """precio de la última operación real que COMPRÓ ese lado en (t − VENT_OP, t]; None si no hubo."""
    d = ops.get(str(mid))
    if not d: return None
    ts_, ps = d[lado]; k = bisect.bisect_right(ts_, t) - 1
    if k < 0 or ts_[k] <= t - VENT_OP: return None
    return ps[k]


print('previas: football-data', len(pre_fd), '· ESPN casados', len(esp), flush=True)


def precio(serie, t):
    """precio de la foto en el minuto t con antigüedad ≤ VIEJO: el tramo [t0, t0+k-1] que contiene t, o el último punto ≤ t."""
    k = bisect.bisect_right(serie['t0'], t) - 1
    if k < 0: return None
    t0, p, n = serie['s'][k]
    ult = t0 + n - 1
    if t <= ult or t - ult <= VIEJO: return p
    return None


def envolvente(serie, t, ancho=2):
    """(mínimo, máximo) de los precios de los minutos t−ancho..t (con antigüedad ≤ VIEJO en cada uno). La API mezcla el medio
    de libros muy abiertos (saltos de ±0,2 de un minuto a otro) con el precio real: para COMPRAR «Más» se paga el máximo reciente
    y para comprar «Menos» 1 − mínimo (precio conservador, solo con información anterior a la foto)."""
    v = [x for x in (precio(serie, u) for u in range(t - ancho, t + 1)) if x is not None]
    return (min(v), max(v)) if v else (None, None)


def goles_validos(r):
    g = [x for x in r['goles'] if x and x[0] is not None]
    try: gl, gv = int(r['gl']), int(r['gv'])
    except Exception: return None
    def reg(gg): return [x for x in gg if x[0] < 91 and (len(x) < 5 or not x[4] or x[4] <= 2)]
    if (sum(x[1] == 'l' for x in g), sum(x[1] == 'v' for x in g)) != (gl, gv):
        g2 = [[x[0], {'l': 'v', 'v': 'l'}.get(x[1], x[1])] + list(x[2:]) if len(x) > 2 and x[2] else x for x in g]
        if (sum(x[1] == 'l' for x in g2), sum(x[1] == 'v' for x in g2)) != (gl, gv): return None
        g = g2
    return sorted([(float(x[0]), x[1]) for x in reg(g)])


def t_prog(mi):
    """minuto de ESPN -> minutos desde el saque (sin retraso): 1ª parte mi−0,5; 45+x -> 45+x; 2ª parte mi + 17 − 0,5."""
    if mi < 46: return (45 + round((mi - 45) * 100)) if mi > 45 else mi - 0.5
    if mi > 90: return 90 + 17 + round((mi - 90) * 100)
    return mi + 17 - 0.5


def resultado(clase, L, g):
    if clase == 'ft': return int(len(g) > L)
    if clase == 'ht': return int(sum(1 for m, _ in g if m < 46) > L)
    if clase == '2h': return int(sum(1 for m, _ in g if m >= 46) > L)
    if clase == 'btts': return int(any(s == 'l' for _, s in g) and any(s == 'v' for _, s in g))


chk = Counter(); retrasos = []; fotos = []
for linea in gzip.open(TOT, 'rt'):
    ev = json.loads(linea); chk['eventos'] += 1
    r = esp.get(ev['id'])
    if not r: chk['sin ESPN'] += 1; continue
    gs = goles_validos(r)
    if gs is None: chk['goles ESPN incoherentes'] += 1; continue
    mk = {}
    for m in ev['mercados']:
        if max(m['final']) < 0.99 or not m.get('serie'): continue
        lados = [str(x).lower() for x in m['lados']]
        if lados not in (['over', 'under'], ['yes', 'no']): continue
        L = m.get('linea') if m['clase'] != 'btts' else 0
        if m['clase'] != 'btts' and L is None: continue
        cambios = [x[0] for i, x in enumerate(m['serie']) if i == 0 or x[1] != m['serie'][i - 1][1]]
        mk[(m['clase'], L)] = dict(m, y=int(m['final'][0] >= 0.99), t0=[x[0] for x in m['serie']], s=m['serie'], cambios=cambios)
    if not mk: chk['sin mercados resueltos'] += 1; continue
    # comprobación de resolución: Polymarket frente al marcador de ESPN (sin prórroga)
    mal = [k for k, m in mk.items() if m['y'] != resultado(k[0], k[1], gs)]
    chk['mercados'] += len(mk)
    if mal:
        chk['partidos con resolución ≠ ESPN'] += 1; chk['mercados con resolución ≠ ESPN'] += len(mal)
        if len(mal) > 1 or mal[0][0] in ('ft', 'btts'): continue   # marcador de ESPN dudoso: fuera el partido entero
        mk.pop(mal[0])
    chk['partidos válidos'] += 1
    # saltos del precio de «Más de k+0,5» (90') tras cada gol: residuo de tiempo de cada gol
    saltos = []   # (instante del salto, residuo, parte)
    for j, (mi, lado) in enumerate(gs):
        m = mk.get(('ft', j + 0.5)); tp = t_prog(mi)
        if not m: continue
        prev = None; hit = None
        for t in range(int(tp) - 4, int(tp) + 16):
            p = precio(m, t)
            if p is None: continue
            if prev is not None and prev < 0.9 and p >= 0.97: hit = t; break
            prev = p
        if hit is not None: saltos.append((hit, hit - tp - 0.5, 1 if mi < 46 else 2))
    for s in saltos: retrasos.append(s[1])
    ini = ev['inicio']; d8 = datetime.fromtimestamp(ini, timezone.utc).strftime('%Y%m%d')
    # previa: λ total del precio de «Más de 2,5» a −5 min (o football-data si está), reparto con el 1X2
    p25 = None
    if ('ft', 2.5) in mk:
        s = mk[('ft', 2.5)]; k = bisect.bisect_right(s['t0'], -5) - 1
        if k >= 0 and s['s'][k][0] + s['s'][k][2] - 1 >= -65: p25 = s['s'][k][1]
    pre = pre_fd.get(str(r['espn']))
    fuente = 'fd' if pre and pre[3] else None
    pH = pA = None
    if pre: pH, pA = pre[0], pre[2]
    else:
        for (i0, tit, pr) in ml_poly.get(d8, []):
            if abs(i0 - ini) > 3 * 3600 or sim(tit, ev['titulo']) < 0.8: continue
            for (tipo, nombre), p in pr.items():
                if tipo != 'ganador': continue
                if sim(nombre, r['local']) > 0.75: pH = p
                elif sim(nombre, r['visitante']) > 0.75: pA = p
            break
    pov = pre[3] if fuente == 'fd' else p25
    if fuente is None and p25 is not None: fuente = 'poly'
    lam = None
    if pov and 0.05 < pov < 0.95:
        lt = MG.lam_de_pov(pov); lam = MG.reparto(lt, pH, pA) if pH and pA and pH + pA > 0.2 else (lt * 0.54, lt * 0.46)
    tasa = TASA.get(r['liga'], 2.65)
    pl = str(int(r['espn']) % 2) if str(r['espn']).isdigit() else '0'
    MA, MB = mod['A'][pl], mod['B'][pl]
    egol = None
    for t in range(-2, 125):
        # retraso causal: saltos ya ocurridos (instante ≤ t)
        r1 = [s[1] for s in saltos if s[0] <= t and s[2] == 1]; r2 = [s[1] for s in saltos if s[0] <= t and s[2] == 2]
        off1 = min(max(statistics.median(r1), -3), 15) if r1 else 3.0
        off2 = min(max(statistics.median(r2), -3), 15) if r2 else off1
        e1 = t - off1
        if e1 < 0.5: continue
        if e1 <= 47: M = min(e1, 45.9); parte = 1
        elif t - off2 < 63: continue   # descanso
        else: M = min(t - off2 - 17, 95); parte = 2
        if parte == 2 and M < 46: M = 46
        # goles ya ocurridos: instante estimado = t_prog + retraso de su parte
        eg = [(t_prog(mi) + (off1 if mi < 46 else off2), mi, lado) for mi, lado in gs]
        if any(t - VENTANA_GOL < e_ <= t for e_, _, _ in eg): continue
        ya = [(mi, lado) for e_, mi, lado in eg if e_ <= t]
        h = sum(1 for _, s in ya if s == 'l'); a = sum(1 for _, s in ya if s == 'v')
        h1 = sum(1 for mi, s in ya if s == 'l' and mi < 46); a1 = sum(1 for mi, s in ya if s == 'v' and mi < 46)
        Mi = int(M)
        el = [math.log(lam[0]), math.log(lam[1])] if lam else None
        pA_ = MG.probs(MA, Mi, h, a, el, [el[1], el[0]], h - h1, a - a1) if lam else {}
        pB_ = MG.probs(MB, Mi, h, a, [math.log(tasa)], [math.log(tasa)], h - h1, a - a1)
        for (clase, L), m in mk.items():
            if clase == 'ht' and parte == 2: continue
            if clase == '2h' and parte == 1: continue
            p = precio(m, t)
            if p is None or not 0.03 <= p <= 0.97: continue
            pmin, pmax = envolvente(m, t)
            if PRECIO == 'ops':
                qo, qu = precio_op(m['id'], 'o', t), precio_op(m['id'], 'u', t)
                pmax = qo if qo is not None else -1.0     # precio de COMPRA de Más (−1: no hubo operación)
                pmin = 1 - qu if qu is not None else 2.0  # 1 − precio de compra de Menos (2: no hubo)
            elif PRECIO == 'ultimo': pmin = pmax = p
            clave = 'btts' if clase == 'btts' else f'{clase}{L}'
            ya_g = (h + a) if clase == 'ft' else (h1 + a1) if clase == 'ht' else (h - h1 + a - a1) if clase == '2h' else None
            if clase != 'btts' and ya_g > L: continue   # ya resuelto
            if clase == 'btts' and h > 0 and a > 0: continue
            # actividad ANTES de la foto: cambios de precio en (t−15, t] y minutos desde el último cambio (el precio de la API es el
            # último cruzado o el medio: sin cambios recientes puede ser un precio viejo sin libro detrás)
            c = m['cambios']; k1 = bisect.bisect_right(c, t); mov = k1 - bisect.bisect_right(c, t - 15); ult = t - c[k1 - 1] if k1 else 999
            fotos.append((ev['id'], ini, r['liga'], t, M, parte, h, a, h1, a1, clase, L, p, m['y'], pA_.get(clave), pB_.get(clave), fuente, lam, mov, ult, pmin, pmax))
q = sorted(retrasos)
print('=== COMPROBACIONES ===')
for k, v in chk.items(): print(f'  {k}: {v}')
if q: print(f'  retraso del gol frente al saque programado (min): mediana {statistics.median(q):+.1f} · p10 {q[len(q)//10]:+.1f} · p90 {q[9*len(q)//10]:+.1f} (n {len(q)})')
print('  fotos', len(fotos), '· partidos', len({f[0] for f in fotos}), '· con λ previa', sum(1 for f in fotos if f[17]), flush=True)


def estad(v):
    n = len(v)
    if n < 2: return n, 0.0, 0.0
    mu = sum(v) / n; sd = math.sqrt(sum((x - mu) ** 2 for x in v) / (n - 1)) or 1e-9
    return n, mu, mu / (sd / math.sqrt(n))


fmt = lambda s: f'n {s[0]:5d} ROI {100*s[1]:+6.1f}% z {s[2]:+5.2f}'

# ---------------------------------------------------------------- sesgo por estado (precio vs modelo vs real)
print('\n=== SESGO por mercado × ventana × goles: precio medio, justo A (con previa), justo B (sin previa), real (una foto por partido) ===')
print('  ROI «conservador» (columna de la derecha): con el precio de las familias (operación real si hay fichero de operaciones; si no, envolvente)')
VIVO = lambda f: f[18] >= 3 and f[19] <= 5   # «vivo»: ≥ 3 cambios de precio en los 15 min previos y el último hace ≤ 5 min
print('  (solo fotos con mercado VIVO: ≥ 3 cambios de precio en los 15 min previos y el último hace ≤ 5 min)')
print('  fotos vivas', sum(1 for f in fotos if VIVO(f)), 'de', len(fotos))
una = {}
for f in fotos:
    if not VIVO(f): continue
    w = int(f[4] // 5 * 5); ya = (f[6] + f[7]) if f[10] in ('ft', 'btts') else (f[8] + f[9]) if f[10] == 'ht' else (f[6] - f[8] + f[7] - f[9])
    est = ya if f[10] != 'btts' else f'{min(f[6],2)}-{min(f[7],2)}'
    k = (f[10], f[11], w, est, f[0])
    if k not in una: una[k] = f
grupo = defaultdict(list)
for (c, L, w, est, _), f in una.items(): grupo[(c, L, w, est)].append(f)
for k in sorted(grupo, key=lambda k: (k[0], k[1], k[2], str(k[3]))):
    v = grupo[k]
    if len(v) < 150: continue
    va = [f for f in v if f[14] is not None]
    ro = estad([(f[13] - coste(f[21])) / coste(f[21]) for f in v if 0.03 <= f[21] <= 0.97])
    ru = estad([((1 - f[13]) - coste(1 - f[20])) / coste(1 - f[20]) for f in v if 0.03 <= 1 - f[20] <= 0.97])
    r0 = estad([(f[13] - coste(f[12])) / coste(f[12]) for f in v])
    print(f'  {k[0]}{k[1]:<4} min {k[2]:2d}-{k[2]+4:<2d} goles {str(k[3]):4s} n {len(v):5d} precio {statistics.mean(f[12] for f in v):.3f} '
          f'A {statistics.mean(f[14] for f in va) if va else float("nan"):.3f} B {statistics.mean([f[15] for f in v if f[15] is not None] or [float("nan")]):.3f} '
          f'real {statistics.mean(f[13] for f in v):.3f} | Más (último precio) ROI {100*r0[1]:+.1f}% | conservador: Más {fmt(ro)} | Menos {fmt(ru)}')

# ---------------------------------------------------------------- familias
VENT = [(a, a + 4) for a in range(1, 45, 5)] + [(a, a + 4) for a in range(46, 90, 5)] + [(22, 26)]
LIQ = {'todas': lambda f: True, 'vivo': VIVO}
FILTRO = {'sin filtro': None, 'A>coste': ('A', 0.0), 'A>coste+3': ('A', 0.03), 'B>coste': ('B', 0.0), 'B>coste+3': ('B', 0.03)}
fam = defaultdict(dict)
for f in fotos:
    (eid, ini, liga, t, M, parte, h, a, h1, a1, clase, L, p, y, pa, pb, fu, lam, mov, ult, pmin, pmax) = f
    liqs = [ln for ln, fl_ in LIQ.items() if fl_(f)]
    if clase == 'btts': est = f'{min(h,2)}-{min(a,2)}'
    else: est = str((h + a) if clase == 'ft' else (h1 + a1) if clase == 'ht' else (h - h1 + a - a1))
    for (w0, w1) in VENT:
        if not w0 <= M < w1 + 1: continue
        for lado in ('mas', 'menos'):
            # precio CONSERVADOR (envolvente de los 3 últimos minutos): es el que decide las familias
            q = pmax if lado == 'mas' else 1 - pmin; yy = y if lado == 'mas' else 1 - y; cst = coste(q)
            if not 0.03 <= q <= 0.97: continue
            for fn, fl in FILTRO.items():
                if fl:
                    pj = pa if fl[0] == 'A' else pb
                    if pj is None: continue
                    pj = pj if lado == 'mas' else 1 - pj
                    if pj - cst <= fl[1]: continue
                for ln in liqs:
                    k = (f'{clase}{L if clase != "btts" else ""}', lado, f'{w0}-{w1}', est, fn, ln)
                    if eid not in fam[k]: fam[k][eid] = (ini, (yy - cst) / cst, f)
res = []
for k, d in fam.items():
    v = sorted(d.values(), key=lambda x: x[0])
    if len(v) < 320: continue
    n = len(v); a_, b_ = n // 2, n // 2 + n // 4; r = [x[1] for x in v]
    tr, ch, bl = estad(r[:a_]), estad(r[a_:b_]), estad(r[b_:])
    pasa = tr[2] > 1 and ch[2] > 1
    res.append(dict(k=k, tr=tr, ch=ch, bl=bl, todo=estad(r), pasa=pasa, aprueba=pasa and bl[1] > 0 and bl[2] > 1.65 and bl[0] >= 80 and bl[1] <= 0.30,
                    sosp=pasa and bl[1] > 0.30 and bl[2] > 1.65 and bl[0] >= 80, filas=v))
nf = len(res); cand = [x for x in res if x['pasa']]; apr = [x for x in res if x['aprueba']]
print('\n  Precio de las familias:', {'ops': f'OPERACIÓN REAL: precio de la última compra (taker) de ese lado en los {VENT_OP:.0f} min anteriores a la foto',
      'envolvente': 'CONSERVADOR (comprar «Más» al máximo de los minutos t−2..t; «Menos» a 1 − el mínimo)', 'ultimo': 'ÚLTIMO precio de la serie'}[PRECIO])
print(f'\n=== FAMILIAS (n ≥ 320 partidos) === {nf} · pasan ENTRENO+ELEGIR {len(cand)} (por azar ~{nf*0.1587**2:.1f}) · APRUEBAN {len(apr)} '
      f'(por azar ~{nf*0.1587**2*0.05:.2f}) · sospechosas (ROI ciego > 30 %) {sum(x["sosp"] for x in res)}')
print('  (las familias se solapan mucho —filtros y ventanas anidados—: el «por azar» supone independencia y es una cota burda)')
for x in sorted(apr, key=lambda x: -x['bl'][2])[:60]:
    print('  APRUEBA', ' · '.join(x['k']), '| entreno', fmt(x['tr']), '| elegir', fmt(x['ch']), '| CIEGO', fmt(x['bl']))
for x in [x for x in res if x['sosp']][:10]: print('  SOSPECHOSA', ' · '.join(x['k']), '| CIEGO', fmt(x['bl']))
print('\n  Mejores a ciegas entre las que pasan entreno+elegir y NO aprueban:')
for x in sorted([x for x in cand if not x['aprueba']], key=lambda x: -x['bl'][2])[:15]:
    print('   ', ' · '.join(x['k']), '| entreno', fmt(x['tr']), '| elegir', fmt(x['ch']), '| CIEGO', fmt(x['bl']))

# ---------------------------------------------------------------- P1T: 1ª parte Más de 2,5 con 2 goles en el min 22-26
print('\n=== COMPROBACIÓN P1T (1ª parte Más de 2,5, 2 goles, min 22-26) ===')
for fn in FILTRO:
  for ln in LIQ:
    for lado in ('mas',):
        d = fam.get(('ht2.5', lado, '22-26', '2', fn, ln)); et = f'{fn} · {ln}'
        if not d: print('  ', et, 'sin fotos'); continue
        v = sorted(d.values(), key=lambda x: x[0]); r = [x[1] for x in v]
        ps = [x[2][12] for x in v]
        rr = estad([(x[2][13] - coste(x[2][12])) / coste(x[2][12]) for x in v])
        print(f'  {et:18s} con el ÚLTIMO precio (sin envolvente): {fmt(rr)}')
        print(f'  {et:18s} {fmt(estad(r))} · precio medio {statistics.mean(ps):.3f} (cuota {1/statistics.mean(ps):.2f}) · real {statistics.mean(x[2][13] for x in v):.3f} '
              f'· justo A {statistics.mean([x[2][14] for x in v if x[2][14] is not None] or [float("nan")]):.3f} · justo B {statistics.mean([x[2][15] for x in v if x[2][15] is not None] or [float("nan")]):.3f}')
        if fn == 'sin filtro':
            por = defaultdict(list)
            for x in v: por[int(x[2][4])].append(x)
            for mm in sorted(por): print(f'     min {mm}: n {len(por[mm])} precio {statistics.mean(x[2][12] for x in por[mm]):.3f} real {statistics.mean(x[2][13] for x in por[mm]):.3f} ROI {100*statistics.mean(x[1] for x in por[mm]):+.1f}%')
            por = defaultdict(list)
            for x in v: por['2-0/0-2' if abs(x[2][6] - x[2][7]) == 2 else '1-1'].append(x)
            for mm in sorted(por): print(f'     {mm}: {fmt(estad([x[1] for x in por[mm]]))} precio {statistics.mean(x[2][12] for x in por[mm]):.3f} real {statistics.mean(x[2][13] for x in por[mm]):.3f}')


# ---------------------------------------------------------------- robustez de las aprobadas
def desglose(nombre, filas, clave):
    g = defaultdict(list)
    for _, roi, f in filas: g[clave(f)].append(roi)
    print(f'    por {nombre}: ' + ' · '.join(f'{k} n {len(v)} ROI {100*statistics.mean(v):+.1f}%' for k, v in sorted(g.items(), key=lambda x: str(x[0])) if len(v) >= 15))


for x in sorted(apr, key=lambda x: -x['bl'][2])[:12]:
    print('\n=== ROBUSTEZ:', ' · '.join(x['k']), '| total', fmt(x['todo']), '===')
    fl = x['filas']
    desglose('semestre', fl, lambda f: f"{datetime.fromtimestamp(f[1], timezone.utc).year}-{1 + (datetime.fromtimestamp(f[1], timezone.utc).month > 6)}")
    desglose('ligas', fl, lambda f: 'top' if f[2] in TOP else 'resto')
    desglose('tramo de precio', fl, lambda f: f"{int(f[12]*10)/10:.1f}")
    desglose('minuto', fl, lambda f: int(f[4]))
    desglose('previa', fl, lambda f: f[16])
    desglose('marcador', fl, lambda f: f'{f[6]}-{f[7]}')
    desglose('cambios de precio 15 min', fl, lambda f: '0-2' if f[18] < 3 else '3-9' if f[18] < 10 else '10+')
    ps = [f[2][12] for f in fl]; lado = x['k'][1]
    q = [(p if lado == 'mas' else 1 - p) for p in ps]
    print(f'    precio medio del lado {statistics.mean(q):.3f} → cuota media {statistics.mean(1/v for v in q):.2f} · acierto {statistics.mean(((f[2][13] if lado == "mas" else 1 - f[2][13])) for f in fl):.3f}')
if SAL:
    json.dump(dict(familias=nf, pasan=len(cand), aprobadas=[dict(k=x['k'], tr=x['tr'], ch=x['ch'], bl=x['bl'], todo=x['todo']) for x in apr],
                   mejores=[dict(k=x['k'], tr=x['tr'], ch=x['ch'], bl=x['bl']) for x in sorted(cand, key=lambda x: -x['bl'][2])[:40]]),
              open(SAL, 'w'), indent=1, ensure_ascii=False)
