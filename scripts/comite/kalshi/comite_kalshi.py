"""Comité a ciegas sobre los mercados deportivos liquidados de Kalshi (salida de kalshi_datos.py).

Familia = deporte × tipo de mercado × lado × tramo de precio × momento (pre = antes del inicio, mid = mitad de partido).
  lado: ganador → favorito / no_favorito (precio del lado comprado ≥ 0,50 o no); total → más (SÍ) / menos (NO);
        spread → cubre (SÍ) / no_cubre (NO); resto → si / no.
  También familias agregadas «TODOS» (todos los deportes de un tipo, y todos los tipos de un deporte) y tramo «todos».
Coste realista por contrato: precio de entrada c = precio del lado + 0,01 (diferencial); comisión de Kalshi (taker)
  = redondeo al céntimo hacia arriba de 0,07 · C · c · (1 − c) para una orden de C = 100 contratos, repartida por contrato.
  Beneficio por unidad apostada: gana → (1 − c − com)/(c + com); pierde → −1.
Independencia: como mucho una apuesta por (familia, evento) — elegida por el ticker, nunca por el resultado.
Prueba estricta en el tiempo (cortes globales por hora de inicio): ENTRENO 50 % → ELEGIR 25 % (z > 1 en ambos, n ≥ 100 / 40)
  → EXAMEN A CIEGAS 25 % final: APRUEBA solo si ROI > 0, z > 1,65 y n ≥ 80. Nada se ajusta mirando el tramo a ciegas.
Uso: python3 comite_kalshi.py <kalshi_mercados.jsonl.gz> [informe.md]   ·   python3 comite_kalshi.py --sintetico"""
import sys, json, gzip, math, random, hashlib, os
from collections import defaultdict, Counter

TRAMOS = [0.02, 0.10, 0.20, 0.30, 0.40, 0.50, 0.60, 0.70, 0.80, 0.90, 0.98]
N_MIN = (100, 40, 80)
Z_MIN = (1.0, 1.0, 1.65)
TASA = 0.07
C_ORDEN = 100
VOL_PRE = 10   # contratos negociados en las 24 h anteriores al momento (dato conocido en ese momento)


def comision(c, mult=1.0):
    """Comisión de Kalshi por contrato: ceil_céntimo(0,07 · C · P · (1−P)) / C."""
    total = TASA * mult * C_ORDEN * c * (1 - c)
    return math.ceil(round(total * 100, 6)) / 100 / C_ORDEN


def tramo(p):
    for a, b in zip(TRAMOS, TRAMOS[1:]):
        if a <= p < b or (b == TRAMOS[-1] and p == b):
            return f'{a:.2f}-{b:.2f}'
    return None


def lado_de(tipo, lado_si, p):
    if tipo == 'ganador':
        return 'favorito' if p >= 0.5 else 'no_favorito'
    if tipo in ('total', 'total_equipo'):
        return 'más' if lado_si else 'menos'
    if tipo == 'spread':
        return 'cubre' if lado_si else 'no_cubre'
    return 'si' if lado_si else 'no'


def beneficio(c, gana):
    com = comision(c)
    coste = c + com
    return (1.0 - coste) / coste if gana else -1.0


def stats(v):
    n = len(v)
    if n == 0:
        return 0, 0.0, 0.0
    m = sum(v) / n
    if n < 2:
        return n, m, 0.0
    var = sum((x - m) ** 2 for x in v) / (n - 1)
    z = m / math.sqrt(var / n) if var > 0 else 0.0
    return n, m, z


def apuestas(filas, usar_ask=False):
    """Genera (familias, evento, ticker, inicio, beneficio, precio) por cada mercado, momento y lado."""
    for r in filas:
        if r.get('result') not in ('yes', 'no') or not r.get('start'):
            continue
        for mom in ('pre', 'mid'):
            q = r.get(mom)
            if not q or q.get('p') is None:
                continue
            if q.get('vol_hasta') is not None and q['vol_hasta'] < VOL_PRE:
                continue   # sin trades en las 24 h previas: precio poco fiable
            for lado_si in (True, False):
                if usar_ask:
                    if lado_si:
                        base = q.get('ask')
                        c = base
                    else:
                        base = q.get('bid')
                        c = None if base is None else 1 - base
                    if c is None or not (0.02 <= c <= 0.98):
                        continue
                    pl = c
                else:
                    pl = q['p'] if lado_si else 1 - q['p']
                    if not (0.02 <= pl <= 0.98):
                        continue
                    c = min(0.99, pl + 0.01)
                gana = (r['result'] == 'yes') == lado_si
                tr = tramo(pl)
                if tr is None:
                    continue
                lado = lado_de(r['tipo'], lado_si, pl)
                dep, tip = r['sport'], r['tipo']
                fams = []
                for d_ in (dep, 'TODOS'):
                    for t_ in (tip, 'TODOS'):
                        if d_ == 'TODOS' and t_ == 'TODOS':
                            continue
                        l_ = lado if t_ != 'TODOS' else ('si' if lado_si else 'no')
                        for tr_ in (tr, 'todos'):
                            fams.append((d_, t_, l_, tr_, mom))
                yield fams, r['event_ticker'], r['ticker'], r['start'], beneficio(c, gana), pl


def comite(filas, salida=None, titulo='Kalshi', usar_ask=False, silencioso=False):
    lineas = []

    def out(*a):
        s = ' '.join(str(x) for x in a)
        lineas.append(s)
        if not silencioso:
            print(s, flush=True)

    inicios = sorted(r['start'] for r in filas if r.get('start') and ('pre' in r or 'mid' in r))
    if len(inicios) < 50:
        out('SIN DATOS SUFICIENTES:', len(inicios), 'mercados con precio. No se puede examinar nada.')
        return {'aprobadas': [], 'examinadas': 0}
    c1, c2 = inicios[len(inicios) // 2], inicios[3 * len(inicios) // 4]
    tramo_de = lambda t: 0 if t < c1 else (1 if t < c2 else 2)
    # una apuesta por (familia, evento): la del ticker con menor hash (no depende del resultado)
    elegido = {}
    for fams, ev, tk, st, ben, pl in apuestas(filas, usar_ask):
        h = hashlib.md5(tk.encode()).hexdigest()
        for f in fams:
            k = (f, ev)
            if k not in elegido or h < elegido[k][0]:
                elegido[k] = (h, st, ben)
    fam = defaultdict(lambda: ([], [], []))
    for (f, ev), (h, st, ben) in elegido.items():
        fam[f][tramo_de(st)].append(ben)
    from datetime import datetime, timezone
    fd = lambda t: datetime.fromtimestamp(t, timezone.utc).strftime('%Y-%m-%d')
    out(f'## Comité {titulo}')
    out(f'Cortes en el tiempo: ENTRENO < {fd(c1)} ≤ ELEGIR < {fd(c2)} ≤ EXAMEN A CIEGAS (hasta {fd(inicios[-1])}); desde {fd(inicios[0])}.')
    res = []
    for f, (a, b, c) in fam.items():
        sa, sb, sc = stats(a), stats(b), stats(c)
        res.append((f, sa, sb, sc))
    total = len(res)
    con_n = [x for x in res if x[1][0] >= N_MIN[0] and x[2][0] >= N_MIN[1]]
    pasa_a = [x for x in con_n if x[1][2] > Z_MIN[0]]
    pasa_ab = [x for x in pasa_a if x[2][2] > Z_MIN[1]]
    examen = pasa_ab
    aprob = [x for x in examen if x[3][0] >= N_MIN[2] and x[3][1] > 0 and x[3][2] > Z_MIN[2]]
    out(f'Familias con datos: {total} · con n suficiente (entreno ≥ {N_MIN[0]}, elegir ≥ {N_MIN[1]}): {len(con_n)}')
    out(f'Pasan ENTRENO (z > 1): {len(pasa_a)} · pasan ENTRENO + ELEGIR → van al EXAMEN A CIEGAS: {len(examen)}')
    esperadas = sum(1 for x in examen if x[3][0] >= N_MIN[2]) * 0.05
    out(f'Examinadas con n ≥ {N_MIN[2]} a ciegas: {sum(1 for x in examen if x[3][0] >= N_MIN[2])} → aprobarían POR AZAR ≈ {esperadas:.1f} '
        f'(5 % unilateral; si se examinasen las {len(con_n)} con n suficiente: ≈ {len(con_n) * 0.05:.0f})')
    out(f'**APRUEBAN: {len(aprob)}**' + ('' if aprob else ' (ninguna)'))
    nom = lambda f: ' × '.join(f)
    fmt = lambda s: f'n {s[0]:5d} ROI {100 * s[1]:+6.1f} % z {s[2]:+5.2f}'
    for x in sorted(aprob, key=lambda x: -x[3][2]):
        out(f'  APROBADA  {nom(x[0]):60s} ENT {fmt(x[1])} | ELE {fmt(x[2])} | CIEGO {fmt(x[3])}')
    out('')
    out('Las 10 mejores en el EXAMEN A CIEGAS (de las que pasaron entreno + elegir), por z:')
    for x in sorted([x for x in examen if x[3][0] > 0], key=lambda x: -x[3][2])[:10]:
        out(f'  {nom(x[0]):60s} ENT {fmt(x[1])} | ELE {fmt(x[2])} | CIEGO {fmt(x[3])}')
    out('')
    out('Patrones estables (ROI > 0 en los tres tramos, n ≥ 100/40/80; ordenadas por la peor z), aunque no aprueben:')
    est = [x for x in res if x[1][0] >= N_MIN[0] and x[2][0] >= N_MIN[1] and x[3][0] >= N_MIN[2]
           and x[1][1] > 0 and x[2][1] > 0 and x[3][1] > 0]
    for x in sorted(est, key=lambda x: -min(x[1][2], x[2][2], x[3][2]))[:15]:
        out(f'  {nom(x[0]):60s} ENT {fmt(x[1])} | ELE {fmt(x[2])} | CIEGO {fmt(x[3])}')
    if not est:
        out('  (ninguno)')
    out('')
    out('Sesgo favorito/no favorito global (todos los deportes y tipos, antes del inicio, un mercado por evento y tramo):')
    cal = defaultdict(lambda: [0, 0, 0.0, []])
    vistos = set()
    for fams, ev, tk, st, ben, pl in apuestas(filas, usar_ask):
        for f in fams:
            if f[0] == 'TODOS' or f[1] != 'TODOS' or f[3] == 'todos' or f[4] != 'pre':
                continue
            k = (ev, f[3], f[2])
            if k in vistos:
                continue
            vistos.add(k)
            c = cal[f[3]]
            c[0] += 1
            c[1] += ben > -1
            c[2] += pl
            c[3].append(ben)
    for tr in sorted(cal):
        n, g, sp, bs = cal[tr]
        out(f'  tramo {tr}: n {n:6d} · precio medio {sp / n:.3f} · acierto {g / n:.3f} · ROI neto {100 * sum(bs) / n:+.1f} %')
    if salida:
        with open(salida, 'a') as fh:
            fh.write('\n'.join(lineas) + '\n\n')
    return {'res': res, 'aprobadas': aprob, 'examinadas': len(examen), 'familias': total, 'con_n': len(con_n), 'estables': est, 'top': sorted(
        [x for x in examen if x[3][0] > 0], key=lambda x: -x[3][2])[:10]}


def sintetico():
    """Comprueba la lógica: (1) mercado justo → aprobadas ≈ azar; (2) una ventaja real plantada → se detecta."""
    random.seed(1)

    def gen(n_ev, ventaja=None):
        filas = []
        for i in range(n_ev):
            dep = random.choice(['NFL', 'NBA', 'MLB', 'NHL', 'futbol'])
            tip = random.choice(['ganador', 'total', 'spread', 'prop'])
            st = 1.6e9 + i * 3600
            for j in range(2):
                p = random.uniform(0.05, 0.95)
                a = min(p, 1 - p) * 0.8
                q = p + random.uniform(-a, a)          # precio a mitad de partido, calibrado: E[q] = p
                qr = q
                if ventaja and dep == ventaja[0] and tip == ventaja[1] and p < 0.5:
                    qr = min(0.99, q + ventaja[2])   # los no favoritos ganan más de lo que dice el precio
                res = 'yes' if random.random() < qr else 'no'
                f = {'ticker': f'T{i}-{j}', 'event_ticker': f'E{i}', 'sport': dep, 'tipo': tip, 'result': res, 'start': st,
                     'pre': {'p': round(p, 3)}, 'mid': {'p': round(q, 3)}}
                filas.append(f)
        return filas

    print('=== Prueba 1: mercado justo (sin ventaja). Debe aprobar ≈ lo esperado por azar (muy pocas) ===')
    r1 = comite(gen(40000), titulo='sintético justo', silencioso=True)
    print(f'familias {r1["familias"]} · examinadas {r1["examinadas"]} · aprobadas {len(r1["aprobadas"])}')
    print('=== Prueba 2: ventaja plantada (NBA ganador, no favorito +15 pp). Debe aprobar alguna familia NBA × ganador × no_favorito ===')
    r2 = comite(gen(60000, ('NBA', 'ganador', 0.15)), titulo='sintético con ventaja', silencioso=True)
    print(f'familias {r2["familias"]} · examinadas {r2["examinadas"]} · aprobadas {len(r2["aprobadas"])}')
    for x in r2['aprobadas'][:8]:
        print('   ', x[0], 'ciego n', x[3][0], 'ROI', round(100 * x[3][1], 1), 'z', round(x[3][2], 2))
    ok = any(x[0][0] in ('NBA', 'TODOS') and x[0][2] == 'no_favorito' for x in r2['aprobadas'])
    print('Comisión: P=0.50 →', comision(0.50), '· P=0.10 →', comision(0.10), '· P=0.90 →', comision(0.90), '(por contrato, orden de 100)')
    print('RESULTADO PRUEBA SINTÉTICA:', 'OK' if ok and len(r1['aprobadas']) <= max(3, 2 * r1['examinadas'] * 0.05 + 2) else 'FALLO')
    return ok


if __name__ == '__main__':
    if '--sintetico' in sys.argv:
        sys.exit(0 if sintetico() else 1)
    ruta = sys.argv[1]
    salida = sys.argv[2] if len(sys.argv) > 2 else None
    if salida and os.path.exists(salida):
        os.remove(salida)
    filas = [json.loads(l) for l in gzip.open(ruta, 'rt')] if os.path.exists(ruta) else []
    print(f'# Comité Kalshi · {len(filas)} mercados con velas')
    print('Mercados con precio previo por deporte × tipo:',
          Counter((r['sport'], r['tipo']) for r in filas if 'pre' in r).most_common())
    print('Mercados con precio a mitad de partido por deporte × tipo:',
          Counter((r['sport'], r['tipo']) for r in filas if 'mid' in r).most_common())
    print('Origen de la hora de inicio:', Counter(r.get('start_src') for r in filas if 'pre' in r))
    print()
    principal = comite(filas, salida, titulo='Kalshi · coste = último precio + 1 céntimo + comisión')
    print()
    print('### Comprobación de sensibilidad (NO decide nada): mismo examen pero comprando al ask real de la vela')
    comite(filas, salida, titulo='Kalshi · coste = ask real + comisión (sensibilidad)', usar_ask=True)
    print()
    print('### Comprobación de sensibilidad (NO decide nada): solo partidos con hora de inicio oficial (milestone o ticker)')
    comite([r for r in filas if r.get('start_src') in ('milestone', 'ticker')], salida, titulo='Kalshi · solo hora oficial (sensibilidad)')
    print()
    print('VEREDICTO:', f'{len(principal["aprobadas"])} familia(s) APRUEBAN' if principal['aprobadas'] else 'NINGUNA familia aprueba')
