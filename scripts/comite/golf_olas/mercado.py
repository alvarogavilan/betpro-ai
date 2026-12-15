"""Golf · olas: ¿descuenta el mercado la ola con más viento? (Kalshi: operaciones reales; Polymarket: operaciones reales)
Uso: python3 -I mercado.py <dir_datos> <dir_tablas> [variable] [umbral]

Para cada mercado de jugador (líder/top-N de R1, top-N/corte/ganador del torneo, cara a cara):
  precio_antes  = última operación real ANTES de la primera salida de R1 (máx. 36 h antes; si no, no entra)
  precio_sorteo = última operación real entre 96 h y 40 h antes de la primera salida (antes de publicarse los horarios)
  resultado     = liquidación oficial (0-100; empates a prorrata)
Se compara, ola tranquila vs ventosa (por la previsión elegida): Σ(resultado − precio) y z = Σ(r − p)/√Σp(1−p).
ROI de comprar el SÍ al precio de la operación (con comisión Kalshi 0,07·p·(1−p)). Sin histórico de Bet365.
"""
import os, sys, csv, json, gzip, glob, math, re, unicodedata
from collections import defaultdict
from datetime import datetime

DIR, TAB = sys.argv[1], sys.argv[2]
KV = sys.argv[3] if len(sys.argv) > 3 else 'hf_v'
THR = float(sys.argv[4]) if len(sys.argv) > 4 else 3.0


def f(x):
    try:
        return float(x)
    except Exception:
        return None


def ts(s):
    try:
        return datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()
    except Exception:
        return None


def norm(s):
    s = unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower()
    s = re.sub(r'[^a-z ]', ' ', s)
    return ' '.join(w for w in s.split() if w not in ('jr', 'sr', 'iii', 'ii'))


R = list(csv.DictReader(open(os.path.join(TAB, 'rondas.csv'))))
J = list(csv.DictReader(open(os.path.join(TAB, 'jugadores.csv'))))
ronda = {(r['ev'], int(r['ronda'])): r for r in R}
jug = defaultdict(dict)
for j in J:
    jug[j['ev']][norm(j['nombre'])] = j
ev_info = {}
for g in ('pga', 'eur'):
    for fz in glob.glob(os.path.join(DIR, 'hist', g, '*.json.gz')):
        e = json.load(gzip.open(fz))
        ev_info[e['id']] = (ts(e.get('inicio')), ts(e.get('fin')), norm(e.get('nombre')), g)


def dw(r, k):
    a, b = f(r.get(f'{k}_M')), f(r.get(f'{k}_T'))
    return None if a is None or b is None else a - b


def primera_salida(ev):
    r = ronda.get((ev, 1))
    if not r:
        return None
    return min(f(r['hM']) or 9e18, f(r['hT']) or 9e18)  # media de la ola de mañana ≈ primera salida + ~1 h


def emparejar_evento(cierre, titulo):
    pal = set(w for w in norm(titulo).split() if len(w) > 3) - {'round', 'leader', 'finishers', 'winner', 'will', 'tournament',
                                                                  'championship', 'open', 'presented', 'make', 'golf', 'head'}
    mejor, mp = None, -1
    for ev, (t0, t1, nom, g) in ev_info.items():
        if not t0 or not cierre or not (t0 - 6 * 86400 <= cierre <= (t1 or t0) + 3 * 86400):
            continue
        p = len(pal & set(nom.split()))
        if p > mp:
            mejor, mp = ev, p
    return mejor if mp >= 1 else None


def buscar(ev, nombre):
    d = jug.get(ev) or {}
    n = norm(nombre)
    if n in d:
        return d[n]
    ap = n.split()[-1] if n else ''
    c = [v for k, v in d.items() if k.split() and k.split()[-1] == ap and k[0] == n[:1]]
    return c[0] if len(c) == 1 else None


def familia(serie):
    if 'R1' in serie:
        return 'R1'
    if 'H2H' in serie or '3BALL' in serie or '5BALL' in serie:
        return 'H2H'
    if 'R2' in serie or 'R3' in serie or 'SCORE' in serie or 'LOW' in serie or 'CUTLINE' in serie or 'UNDERPAR' in serie:
        return None
    return 'TORNEO'


def precio_hasta(trades, t, desde=None):
    """Última operación real (cualquier lado) antes de t (y después de 'desde')."""
    best = None
    for tt, p, c, lado in trades:
        x = ts(tt)
        if x is None or p is None or x >= t or (desde and x < desde):
            continue
        if best is None or x > best[0]:
            best = (x, float(p))
    return best


filas = []
for fz in glob.glob(os.path.join(DIR, 'kalshi2', '*', '*.json.gz')):
    ms = json.load(gzip.open(fz))
    if not ms:
        continue
    serie = os.path.basename(os.path.dirname(fz))
    fam = familia(serie)
    if not fam:
        continue
    cierre = sorted(ts(m.get('close_time')) or 0 for m in ms)[len(ms) // 2]
    ev = emparejar_evento(cierre, ms[0].get('title') or '')
    if not ev:
        continue
    T = primera_salida(ev)
    r1, r2 = ronda.get((ev, 1)), ronda.get((ev, 2))
    if not T or not r1:
        continue
    T -= 3600  # media de la ola de mañana menos 1 h ≈ antes de la primera salida
    d1 = dw(r1, KV); d2 = dw(r2, KV) if r2 else None
    for m in ms:
        sv = m.get('settlement_value')
        if sv is None and m.get('settlement_value_dollars') is not None:
            sv = float(m['settlement_value_dollars']) * 100
        if sv is None:
            sv = 100.0 if m.get('result') == 'yes' else (0.0 if m.get('result') == 'no' else None)
        if sv is None:
            continue
        j = buscar(ev, m.get('yes_sub_title') or '')
        if not j or j['ola1'] not in ('M', 'T'):
            continue
        pa = precio_hasta(m.get('trades') or [], T, T - 36 * 3600)
        ps = precio_hasta(m.get('trades') or [], T - 40 * 3600, T - 96 * 3600)
        if not pa:
            continue
        if fam == 'R1' or (fam == 'H2H' and 'ROUND' in (m.get('title') or '').upper()):
            d = d1
        else:
            d = (d1 - d2) if (d1 is not None and d2 is not None) else None
        filas.append({'serie': serie, 'fam': fam, 'ev': ev, 'fecha': j['fecha'], 'jug': j['nombre'], 'ola1': j['ola1'],
                      'd': d, 'p': pa[1], 'p_sorteo': ps[1] if ps else None, 'r': float(sv), 'kev': m.get('event_ticker')})

print('=' * 100)
print(f'MERCADO (Kalshi, operaciones reales) · variable {KV} · umbral {THR} mph')
print('=' * 100)
print(f'mercados de jugador emparejados con olas y con operación antes de la 1.ª salida: {len(filas)} · '
      f'torneos {len(set(x["ev"] for x in filas))} · {min((x["fecha"] for x in filas), default="")} → {max((x["fecha"] for x in filas), default="")}')


def resumen(xs, nombre):
    if not xs:
        print(f'  {nombre:<40} n=0'); return
    n = len(xs); sp = sum(x['p'] for x in xs) / 100; sr = sum(x['r'] for x in xs) / 100
    vv = sum((x['p'] / 100) * (1 - x['p'] / 100) for x in xs)
    z = (sr - sp) / math.sqrt(vv) if vv > 0 else 0
    gan = [((x['r'] - x['p'] - 0.07 * x['p'] * (100 - x['p']) / 100) / x['p']) for x in xs if x['p'] > 0]
    print(f'  {nombre:<40} n={n:>5}  Σprecio {sp:7.2f}  Σresultado {sr:7.2f}  exceso {sr-sp:+7.2f}  z {z:+.2f}  '
          f'ROI comprar SÍ {sum(gan)/len(gan):+.1%}')


olas_kev = defaultdict(set)
for x in filas:
    olas_kev[x['kev']].add(x['ola1'])
for fam in ('R1', 'TORNEO', 'H2H'):
    xs = [x for x in filas if x['fam'] == fam and (fam != 'H2H' or len(olas_kev[x['kev']]) == 2)]
    print(f'\n{fam}: {len(xs)} mercados · series {sorted(set(x["serie"] for x in xs))}')
    con = [x for x in xs if x['d'] is not None and abs(x['d']) >= THR]
    calma = [x for x in con if x['ola1'] == ('T' if x['d'] > 0 else 'M')]
    vent = [x for x in con if x not in calma]
    resumen(xs, 'todos')
    resumen(calma, f'ola tranquila (|Δ| ≥ {THR})')
    resumen(vent, f'ola ventosa (|Δ| ≥ {THR})')
    sin = [x for x in xs if x['d'] is not None and abs(x['d']) < THR]
    resumen(sin, f'olas parecidas (|Δ| < {THR})')
    # ¿el precio se movió hacia la ola tranquila al publicarse los horarios?
    mv = [(x['p'] - x['p_sorteo'], x) for x in con if x['p_sorteo'] is not None]
    if mv:
        mc = [d for d, x in mv if x in calma]; mvn = [d for d, x in mv if x not in calma]
        if mc and mvn:
            print(f'  movimiento del precio desde antes del sorteo de horarios: tranquila {sum(mc)/len(mc):+.2f} c (n {len(mc)}) · '
                  f'ventosa {sum(mvn)/len(mvn):+.2f} c (n {len(mvn)})')
json.dump(filas, open(os.path.join(TAB, 'mercado_filas.json'), 'w'))
