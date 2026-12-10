"""Empate «sí» en directo en Polymarket (fútbol) con el MARCADOR real de cada momento y el modelo justo.
Entradas (release empate-vivo-hist + base local): empate_poly.jsonl.gz (extraer.py), espn_poly.jsonl.gz (espn_poly.py),
modelo_justo.json (modelo_justo.py) y base_justa.jsonl.gz (cuotas previas de las casas por partido ESPN).
1) Comprueba que el mercado «draw» es el empate a 90' (resolución vs marcador de ESPN sin prórroga).
2) Estima el retraso real del saque de cada partido alineando los goles de ESPN con los saltos del precio del empate.
3) Foto a +30/+45/+60/+75 min del inicio programado: precio, marcador (nivelado o no), minuto de partido, precio justo.
4) Sesgo del mercado frente al modelo por minuto y marcador.
5) Familias (minuto × marcador × tramo de precio × filtro de ventaja del modelo × grupo de ligas): ENTRENO 50 % → ELEGIR 25 %
   (z>1 en ambos) → CIEGO 25 % (ROI>0, z>1,65, n≥80; ROI>30 % = sospechosa). Coste por acción: p + 0,01 + 0,05·p(1−p).
6) Robustez de las aprobadas: ligas, temporadas, tramos, liquidez.
Por defecto (sin sesgos): VOL_MIN=0, VIEJO=1 (precio de la foto con ≤1 min de antigüedad), DESPUES=0. Con VOL_MIN=10000 o
DESPUES>0 se reproducen los dos sesgos que encontramos (volumen final y «no hubo gol después»).
Uso: python3 -I analisis_poly.py <empate_poly.jsonl.gz> <espn_poly.jsonl.gz> <modelo_justo.json> <base_justa.jsonl.gz> [salida.json]"""
import sys, json, gzip, math, bisect, re, statistics, unicodedata, difflib
from collections import defaultdict, Counter
sys.path.insert(0, __file__.rsplit('/', 1)[0])
import modelo_justo as MJ  # noqa: E402

EMP, ESP, MOD, BASE = sys.argv[1:5]
SAL = sys.argv[5] if len(sys.argv) > 5 else None
import os
DESPUES = float(os.environ.get('DESPUES', '0'))   # >0 MIRA AL FUTURO (exige que no haya gol después de la foto): solo para demostrar el sesgo
VIEJO = float(os.environ.get('VIEJO', '1'))   # antigüedad máxima del precio de la foto (min)
VOL_MIN = float(os.environ.get('VOL_MIN', '0'))   # OJO: el volumen es el FINAL (incluye el directo) -> sesgo de selección; ver sección
TOP = {'eng.1', 'esp.1', 'ger.1', 'ita.1', 'fra.1', 'uefa.champions', 'uefa.europa', 'uefa.europa.conf'}
coste = lambda p: p + 0.01 + 0.05 * p * (1 - p)
mod = json.load(open(MOD))['modelo']
pre_casas = {}
for l in gzip.open(BASE, 'rt'):
    r = json.loads(l)
    if r.get('pre'): pre_casas[r['id']] = r['pre']
esp = {}
for l in gzip.open(ESP, 'rt'):
    r = json.loads(l)
    if r.get('ok'): esp[r['id']] = r


def norm(x):
    x = unicodedata.normalize('NFKD', str(x)).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', ' ', re.sub(r'\b(fc|cf|afc|sc|ac|cd|club|de|the)\b', ' ', x)).strip()


def sim(a, b):
    a, b = norm(a), norm(b)
    return 1.0 if a and (a == b or a in b or b in a) else difflib.SequenceMatcher(None, a, b).ratio()


def precio_en(serie, tiempos, t, viejo=10):
    k = bisect.bisect_right(tiempos, t) - 1
    if k < 0 or serie[k][0] < t - viejo: return None
    return serie[k][1]


def goles_validos(r):
    """[(minuto, lado, instante real o None)] sin prórroga, con lados cuadrando con el marcador (o None)."""
    g = [x for x in r['goles'] if x and x[0] is not None]
    try: gl, gv = int(r['gl']), int(r['gv'])
    except Exception: return None
    reg = [x for x in g if not (x[0] >= 91 and abs(x[0] - round(x[0])) < 1e-9) and (len(x) < 5 or not x[4] or x[4] <= 2)]
    nl, nv = sum(x[1] == 'l' for x in g), sum(x[1] == 'v' for x in g)
    if (nl, nv) != (gl, gv):
        # goles en propia puerta atribuidos al equipo del jugador: probar a darles la vuelta
        g2 = [[x[0], {'l': 'v', 'v': 'l'}.get(x[1], x[1])] + list(x[2:]) if len(x) > 2 and x[2] else x for x in g]
        if (sum(x[1] == 'l' for x in g2), sum(x[1] == 'v' for x in g2)) != (gl, gv): return None
        reg = [x for x in g2 if not (x[0] >= 91 and abs(x[0] - round(x[0])) < 1e-9) and (len(x) < 5 or not x[4] or x[4] <= 2)]
    return [(x[0], x[1], x[5] if len(x) > 5 else None) for x in reg]


def t_prog(minuto):
    """minuto de ESPN -> minutos desde el saque programado, sin retraso (descanso de 15 min + ~2 de añadido de la 1ª parte)."""
    return minuto if minuto < 46 else minuto + 17


def t_real(wc, inicio):
    """instante real del gol (wallclock del summary de ESPN) en minutos desde el inicio programado"""
    if not wc: return None
    try:
        from datetime import datetime
        x = (datetime.fromisoformat(str(wc).replace('Z', '+00:00')).timestamp() - inicio) / 60
        return x if -5 < x < 200 else None
    except Exception: return None


def minuto_partido(e):
    """minutos transcurridos desde el saque real -> minuto de partido (46 = descanso)."""
    if e <= 47: return min(e, 45.9)
    if e < 63: return 46
    return min(e - 17, 95)


# ---------------------------------------------------------------- recorrer partidos
fotos = []; chk = Counter(); retrasos = []; sesgo_rows = []
for linea in gzip.open(EMP, 'rt'):
    ev = json.loads(linea)
    ems = [m for m in ev['mercados'] if m['tipo'] == 'empate']
    m = max(ems, key=lambda x: x['volumen'] or 0)
    chk['eventos'] += 1
    if [str(x).lower() for x in m['lados']] != ['yes', 'no']: chk['lados raros'] += 1; continue
    if max(m['final']) < 0.99: chk['sin resolver'] += 1; continue
    si = m['final'][0] >= 0.99
    r = esp.get(ev['id'])
    if not r: chk['sin ESPN'] += 1; continue
    gs = goles_validos(r)
    if gs is None: chk['goles ESPN incoherentes'] += 1; continue
    hl = sum(1 for x in gs if x[1] == 'l'); hv = sum(1 for x in gs if x[1] == 'v')
    nivel90 = hl == hv
    chk['con ESPN y goles'] += 1
    if nivel90 != si:
        chk['resolución ≠ empate a 90 (ESPN)'] += 1
        if chk['resolución ≠ empate a 90 (ESPN)'] <= 12: print('  DESCUADRE', ev['titulo'], r['local'], r['gl'], '-', r['gv'], r['visitante'], 'goles', gs, 'mercado sí' if si else 'mercado no', m['pregunta'])
        continue
    if not re.search(r'draw|empate|tie', str(m['pregunta']), re.I): chk['pregunta sin «draw»'] += 1
    serie = m['serie']; tiempos = [x[0] for x in serie]
    # retraso del saque: salto del precio del empate tras cada gol
    res = []
    for (mi, lado, wc) in gs:
        tp = t_prog(mi)
        cand = [(abs(serie[k][1] - serie[k - 1][1]), serie[k][0]) for k in range(1, len(serie)) if tp - 4 <= serie[k][0] <= tp + 16]
        if cand:
            d, tt = max(cand)
            if d >= 0.06: res.append(tt - tp - 2.5)   # el punto de 5 min recoge el gol ~2,5 min después de media
    retraso = statistics.median(res) if res else None
    if retraso is not None: retrasos.append(retraso)
    off = min(max(retraso if retraso is not None else 3.0, -3), 15)
    pre = pre_casas.get(f"{r['liga']}:{r['espn']}")
    fuente_pre = 'casas'
    if not pre:
        # previa de Polymarket (−5 min): empate + ganador local/visitante normalizados
        pd_ = precio_en(serie, tiempos, -5, 60)
        ph = pa = None
        for g in ev['mercados']:
            if g['tipo'] != 'ganador' or not g.get('serie'): continue
            nombre = g.get('grupo') or g.get('pregunta')
            p0 = precio_en(g['serie'], [x[0] for x in g['serie']], -5, 60)
            if p0 is None: continue
            if sim(nombre, r['local']) > 0.75: ph = p0
            elif sim(nombre, r['visitante']) > 0.75: pa = p0
        if pd_ and ph and pa: s = pd_ + ph + pa; pre = (ph / s, pd_ / s, pa / s); fuente_pre = 'poly'
    vol = m['volumen'] or 0
    for t in range(20, 91, 5):
        p = precio_en(serie, tiempos, t, VIEJO)
        if p is None: continue
        lo, hi = bisect.bisect_left(tiempos, t - 30), bisect.bisect_right(tiempos, t)
        movido = len({x[1] for x in serie[lo:hi]}) >= 4
        abierto = not m.get('cierre') or m['cierre'] >= ev['inicio'] + 60 * t + 300
        if not abierto: continue
        # estado: goles con instante estimado ≤ t; descartar si hay un gol cerca del instante de la foto
        eg = [(t_real(wc, ev['inicio']) if t_real(wc, ev['inicio']) is not None else t_prog(mi) + off, lado) for (mi, lado, wc) in gs]
        if any(t - 8 < e_ <= t + DESPUES for e_, _ in eg): continue
        h = sum(1 for e_, lado in eg if e_ <= t and lado == 'l'); a = sum(1 for e_, lado in eg if e_ <= t and lado == 'v')
        M = minuto_partido(t - off)
        justo = MJ.predecir(mod, int(round(M)), h, a, pre) if pre else None
        fotos.append(dict(ev=ev['id'], liga=r['liga'], dep=ev['deporte'], ini=ev['inicio'], t=t, M=round(M, 1), h=h, a=a, p=p, si=si, vol=vol,
                          movido=movido, justo=justo, pre=pre, fpre=fuente_pre if pre else None, off=off, fav=(None if not pre else ('l' if pre[0] > pre[2] else 'v'))))
print('=== COMPROBACIONES ===')
for k, v in chk.items(): print(f'  {k}: {v}')
if retrasos:
    q = sorted(retrasos); print(f'  retraso estimado del saque (min): mediana {statistics.median(q):+.1f} · p10 {q[len(q)//10]:+.1f} · p90 {q[9*len(q)//10]:+.1f} (n {len(q)})')
print('  fotos', len(fotos), '· con precio justo', sum(1 for f in fotos if f['justo'] is not None), '· previa casas', sum(1 for f in fotos if f['fpre'] == 'casas'), '· previa poly', sum(1 for f in fotos if f['fpre'] == 'poly'))


def clase(f):
    d = f['h'] - f['a']
    if d == 0: return '0-0' if f['h'] == 0 else '1-1+'
    if abs(d) == 1:
        if f['fav'] is None: return '±1'
        return '±1 gana fav' if (d > 0) == (f['fav'] == 'l') else '±1 gana nofav'
    return '±2+'


def estad(v):
    n = len(v)
    if n < 2: return n, 0.0, 0.0
    mu = sum(v) / n; sd = math.sqrt(sum((x - mu) ** 2 for x in v) / (n - 1)) or 1e-9
    return n, mu, mu / (sd / math.sqrt(n))


# ---------------------------------------------------------------- sesgo de selección por volumen final
print('\n=== SESGO DE SELECCIÓN: el volumen de gamma es el TOTAL al cierre (incluye el directo) ===')
print('  Calibración del precio previo (−5 min) del empate por tramo de volumen final: si el filtro de volumen no mirara al futuro, «real» ≈ «precio» en todos.')
cal = defaultdict(lambda: [0, 0.0, 0])
for linea in gzip.open(EMP, 'rt'):
    ev = json.loads(linea); m = max([x for x in ev['mercados'] if x['tipo'] == 'empate'], key=lambda x: x['volumen'] or 0)
    if max(m['final']) < 0.99 or [str(x).lower() for x in m['lados']] != ['yes', 'no']: continue
    p = precio_en(m['serie'], [x[0] for x in m['serie']], -5, 60)
    if p is None: continue
    v = m['volumen'] or 0
    b = '2-5k' if v < 5e3 else '5-10k' if v < 1e4 else '10-25k' if v < 2.5e4 else '25-50k' if v < 5e4 else '50-250k' if v < 2.5e5 else '>250k'
    c = cal[b]; c[0] += 1; c[1] += p; c[2] += m['final'][0] >= 0.99
for b in ('2-5k', '5-10k', '10-25k', '25-50k', '50-250k', '>250k'):
    n, s, w = cal[b]
    if n: print(f'  volumen {b:8s} n {n:5d} precio previo medio {s/n:.3f} empates reales {w/n:.3f} dif {100*(w-s)/n:+.1f} pts')
print('  Con el modelo justo (independiente del volumen):')
for b, cond in (('<10k', lambda f: f['vol'] < 1e4), ('≥10k', lambda f: f['vol'] >= 1e4)):
    v = [f for f in fotos if cond(f) and f['justo'] is not None and f['movido'] and f['t'] in (30, 45, 60, 75)]
    if v: print(f'  fotos vol {b}: n {len(v)} precio {statistics.mean(f["p"] for f in v):.3f} justo {statistics.mean(f["justo"] for f in v):.3f} real {statistics.mean(f["si"] for f in v):.3f}')

base = [f for f in fotos if f['vol'] >= VOL_MIN and f['movido']]
print(f'\nfotos con volumen ≥{VOL_MIN:.0f} $ y precio movido en los 30 min previos: {len(base)} ({len({f["ev"] for f in base})} partidos)')

# ---------------------------------------------------------------- sesgo frente al modelo
print('\n=== SESGO: precio de Polymarket vs modelo justo vs frecuencia real (precio movido; filtro de volumen VOL_MIN) ===')
print('  t = min desde el inicio programado; M = minuto de partido medio. ROI = comprar el empate a ese precio con coste.')
for t in (30, 45, 60, 75):
    for c in ('0-0', '1-1+', '±1 gana fav', '±1 gana nofav', '±2+'):
        v = [f for f in base if f['t'] == t and clase(f) == c]
        if len(v) < 30: continue
        vj = [f for f in v if f['justo'] is not None]
        roi = estad([(f['si'] - coste(f['p'])) / coste(f['p']) for f in v])
        print(f'  t+{t} {c:14s} n {len(v):5d} M {statistics.mean(f["M"] for f in v):4.1f} precio {statistics.mean(f["p"] for f in v):.3f} '
              f'justo {statistics.mean(f["justo"] for f in vj) if vj else float("nan"):.3f} (n {len(vj)}) real {statistics.mean(f["si"] for f in v):.3f} '
              f'ROI {100*roi[1]:+6.1f}% z {roi[2]:+.2f}')

# ---------------------------------------------------------------- familias
TRAMOS = {'0.10-0.20': (0.10, 0.20), '0.15-0.30': (0.15, 0.30), '0.20-0.30': (0.20, 0.30), '0.30-0.40': (0.30, 0.40), '0.30-0.45': (0.30, 0.45),
          '0.40-0.50': (0.40, 0.50), '0.45-0.60': (0.45, 0.60), '0.15-0.45': (0.15, 0.45), '0.10-0.70': (0.10, 0.70)}
ESTADOS = {'nivelado': lambda c: c in ('0-0', '1-1+'), '0-0': lambda c: c == '0-0', '1-1+': lambda c: c == '1-1+',
           '±1': lambda c: c.startswith('±1'), '±1 gana fav': lambda c: c == '±1 gana fav', '±1 gana nofav': lambda c: c == '±1 gana nofav',
           'no nivelado': lambda c: c not in ('0-0', '1-1+'), 'cualquiera': lambda c: True}
VENTAJA = {'sin filtro': None, 'justo>coste': 0.0, 'justo>coste+3': 0.03, 'justo>coste+6': 0.06}
LIGAS = {'todas': lambda f: True, 'top': lambda f: f['liga'] in TOP, 'resto': lambda f: f['liga'] not in TOP}
fam = defaultdict(list)
for f in base:
    c = clase(f); cst = coste(f['p']); roi = (f['si'] - cst) / cst
    for tn, (lo, hi) in TRAMOS.items():
        if not lo <= f['p'] <= hi: continue
        for en, fe in ESTADOS.items():
            if not fe(c): continue
            for vn, vm in VENTAJA.items():
                if vm is not None and (f['justo'] is None or f['justo'] - cst <= vm): continue
                for ln, fl in LIGAS.items():
                    if fl(f): fam[(f't+{f["t"]}', en, tn, vn, ln)].append((f['ini'], roi, f))
res = []
for k, v in fam.items():
    if len(v) < 320: continue
    v.sort(key=lambda x: x[0]); n = len(v); a, b = n // 2, n // 2 + n // 4
    r = [x[1] for x in v]
    tr, ch, bl = estad(r[:a]), estad(r[a:b]), estad(r[b:])
    pasa = tr[2] > 1 and ch[2] > 1
    aprueba = pasa and bl[1] > 0 and bl[2] > 1.65 and bl[0] >= 80 and bl[1] <= 0.30
    sosp = pasa and bl[1] > 0.30 and bl[2] > 1.65 and bl[0] >= 80
    res.append(dict(k=k, tr=tr, ch=ch, bl=bl, pasa=pasa, aprueba=aprueba, sosp=sosp, filas=v))
nf = len(res); cand = [x for x in res if x['pasa']]; apr = [x for x in res if x['aprueba']]
fmt = lambda s: f'n {s[0]:5d} ROI {100*s[1]:+6.1f}% z {s[2]:+5.2f}'
print(f'\n=== FAMILIAS (n≥320) === {nf} · pasan ENTRENO+ELEGIR {len(cand)} (por azar ~{nf*0.1587**2:.1f}) · APRUEBAN {len(apr)} '
      f'(por azar ~{nf*0.1587**2*0.05:.2f}) · sospechosas {sum(x["sosp"] for x in res)}')
print('  (las familias se solapan mucho: el «por azar» supone independencia y es una cota burda)')
for x in sorted(apr, key=lambda x: -x['bl'][2])[:40]:
    print('  APRUEBA', ' · '.join(x['k']), '| entreno', fmt(x['tr']), '| elegir', fmt(x['ch']), '| CIEGO', fmt(x['bl']))
for x in [x for x in res if x['sosp']][:10]:
    print('  SOSPECHOSA', ' · '.join(x['k']), '| CIEGO', fmt(x['bl']))
print('\n  Mejores a ciegas entre las que pasan entreno+elegir y NO aprueban:')
for x in sorted([x for x in cand if not x['aprueba']], key=lambda x: -x['bl'][2])[:10]:
    print('   ', ' · '.join(x['k']), '| entreno', fmt(x['tr']), '| elegir', fmt(x['ch']), '| CIEGO', fmt(x['bl']))
print('\n  Contraste (lo que NO debería funcionar): estados no nivelados y ±2+, mejores familias')
for x in sorted([x for x in res if x['k'][1] in ('no nivelado', '±1', '±1 gana fav')], key=lambda x: -x['bl'][2])[:5]:
    print('   ', ' · '.join(x['k']), '| entreno', fmt(x['tr']), '| elegir', fmt(x['ch']), '| CIEGO', fmt(x['bl']))


# ---------------------------------------------------------------- robustez
def desglose(nombre, filas, clave):
    g = defaultdict(list)
    for _, roi, f in filas: g[clave(f)].append(roi)
    print(f'    por {nombre}: ' + ' · '.join(f'{k} n {len(v)} ROI {100*statistics.mean(v):+.1f}%' for k, v in sorted(g.items(), key=lambda x: str(x[0])) if len(v) >= 15))


elegidas = sorted(apr, key=lambda x: -x['bl'][2])[:6]
from datetime import datetime, timezone
for x in elegidas:
    print('\n=== ROBUSTEZ:', ' · '.join(x['k']), '===')
    fl = x['filas']
    desglose('año', fl, lambda f: datetime.fromtimestamp(f['ini'], timezone.utc).year)
    desglose('semestre', fl, lambda f: f"{datetime.fromtimestamp(f['ini'], timezone.utc).year}-{1 + (datetime.fromtimestamp(f['ini'], timezone.utc).month > 6)}")
    desglose('liga (≥15)', fl, lambda f: f['liga'])
    desglose('tramo', fl, lambda f: f"{int(f['p']*20)/20:.2f}")
    desglose('liquidez', fl, lambda f: '10-50k' if f['vol'] < 5e4 else '50-250k' if f['vol'] < 2.5e5 else '>250k')
    desglose('marcador', fl, lambda f: f"{min(f['h'],f['a'])}-{min(f['h'],f['a'])}" if f['h'] == f['a'] else f"dif{abs(f['h']-f['a'])}")
    desglose('previa', fl, lambda f: f['fpre'])
    desglose('pD previa', fl, lambda f: '?' if not f['pre'] else '<0.25' if f['pre'][1] < 0.25 else '0.25-0.29' if f['pre'][1] < 0.29 else '≥0.29')
    desglose('minuto de partido', fl, lambda f: f"{int(f['M'] // 10 * 10)}")

# ---------------------------------------------------------------- umbral de cuota del modelo
print('\n=== ¿A partir de qué cuota (1/precio) es +EV? (modelo justo; fotos con justo, vol ≥10k) ===')
for t in (30, 45, 60, 75):
    for c in ('0-0', '1-1+', '±1 gana nofav', '±1 gana fav'):
        v = [f for f in base if f['t'] == t and clase(f) == c and f['justo'] is not None]
        if len(v) < 50: continue
        bien = [f for f in v if f['justo'] > coste(f['p'])]
        r1 = estad([(f['si'] - coste(f['p'])) / coste(f['p']) for f in bien]); r0 = estad([(f['si'] - coste(f['p'])) / coste(f['p']) for f in v if f not in bien])
        print(f'  t+{t} {c:14s} justo medio {statistics.mean(f["justo"] for f in v):.3f} → cuota justa {1/statistics.mean(f["justo"] for f in v):.2f} '
              f'| con ventaja del modelo: {fmt(r1)} | sin ventaja: {fmt(r0)}')
if SAL:
    json.dump(dict(fotos=len(fotos), aprobadas=[dict(k=x['k'], tr=x['tr'], ch=x['ch'], bl=x['bl']) for x in apr]), open(SAL, 'w'), indent=1, ensure_ascii=False)
