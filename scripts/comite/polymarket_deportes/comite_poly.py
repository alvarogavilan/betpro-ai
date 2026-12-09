"""Comité Polymarket deportes (todo menos esports). Lee el jsonl.gz de poly_datos.py.
Familia = nivel (liga / grupo de deporte / todos) × tipo de mercado × lado × tramo de precio × momento.
  lado: favorito/no favorito (dos equipos), si/no, mas/menos;  momento: previo (5 min antes), directo +30/+60/+90 min,
  'mov_sube'/'mov_baja' (el lado subió/bajó >5 pts en las 24 h previas, apuesta al previo) y futuros a 30 y 7 días.
Coste: precio + 1 céntimo (+ comisión si el mercado la tiene activada). Una apuesta por evento y familia (media de sus mercados).
Prueba en el tiempo dentro de cada familia: ENTRENO 50 % → ELEGIR 25 % (z>1 en ambos, n≥100/40) → EXAMEN A CIEGAS 25 %:
aprueba solo si ROI>0, z>1,65 y n≥80. Lo ciego no se usa para elegir nada.
Uso: python3 comite_poly.py <datos.jsonl.gz>"""
import sys, gzip, json, re, math, os, bisect
from array import array
from collections import defaultdict, Counter

TRAMOS = [0.03, 0.15, 0.30, 0.45, 0.55, 0.70, 0.85, 0.97]
COSTE = 0.01
TASA_FEE = float(os.environ.get('FEE_TASA', '0.05'))   # si el mercado tiene comisión pero no trae feeSchedule
N_MIN_TOTAL = 320
VOL_MIN = float(os.environ.get('VOL_MIN', '10000'))   # 2.000 $ no bastó: los mercados de 2-10 k$ dan precios fantasma
CON_LINEA = ('spreads', 'totals', 'first_half_spreads', 'first_half_totals', 'soccer_team_totals', 'team_totals')
CALIB = defaultdict(lambda: [0, 0.0, 0.0])   # (tipo, tramo del lado 0) -> n, suma precio, suma gana
SOSPECHA = 0.30   # ROI a ciegas >30 %: casi siempre precio no ejecutable (lección de Kalshi/esports)


def grupo(dep):
    d = dep.lower()
    for g, rx in [('futuros', r'^futuros$'), ('baloncesto', r'nba|wnba|ncaab|cbb|bkn|basket|euroleague|acb|bbl|kbl|nbl|cba|wcbb'),
                  ('futbol_am', r'nfl|ncaaf|cfb|cfl|ufl|xfl'), ('beisbol', r'mlb|kbo|npb|baseball|wbc'),
                  ('hockey', r'nhl|khl|shl|hockey|ahl|liiga|del'), ('tenis', r'atp|wta|tennis|itf|challenger'),
                  ('combate', r'ufc|mma|box|pfl|bellator'), ('f1', r'^f1|formula|nascar|indy|motogp'), ('golf', r'golf|pga|liv|lpga'),
                  ('cricket', r'cric|ipl|t20|odi|test|bbl|psl|cpl'), ('rugby', r'rugby|nrl|super-rugby|six'), ('afl', r'afl')]:
        if re.search(rx, d): return g
    return 'futbol'   # el resto de /sports son ligas de fútbol (epl, lal, bun, sea, fl1, ucl, mls…)


def tipo_de(e, m):
    q = str(m.get('pregunta') or '').lower(); t = (m.get('tipo') or '').lower()
    if e['clase'] == 'futuro': return 'futuro'
    if re.search(r'\bdraw\b|empate|\btie\b', q) and t in ('', 'moneyline', 'child_moneyline', 'draw'): return 'empate'
    if t in ('moneyline', 'child_moneyline'): return 'ganador'
    if t: return t
    if 'both teams' in q: return 'both_teams_to_score'
    if re.search(r'o/u|over|under|total', q): return 'totals'
    if re.search(r'spread|\([+-]\d', q): return 'spreads'
    if re.search(r' vs\.? ', q): return 'ganador'
    return 'otro'


def precio_en(serie, t, viejo, tiempos=None):
    """Último precio con instante ≤ t y no más viejo que `viejo` minutos."""
    tiempos = tiempos or [x[0] for x in serie]
    k = bisect.bisect_right(tiempos, t) - 1
    if k < 0 or serie[k][0] < t - viejo: return None
    return serie[k][1]


def tasa_fee(m):
    """(tasa, exponente) de la comisión de taker. Polymarket cobra en deportes desde 2026 (feeType sports_fees_v3,
    feeSchedule rate 0,05, exponente 1, solo taker). Se usa la versión prudente: comisión por acción = tasa × (p(1−p))^exp
    (1,25 céntimos a p=0,5). Mercados sin feesEnabled: 0."""
    f = m.get('fee') or {}
    if str(f.get('feesEnabled')).lower() not in ('true', '1'): return (0.0, 1.0)
    sch = f.get('feeSchedule') or {}
    try: return (float(sch.get('rate')), float(sch.get('exponent') or 1))
    except Exception: return (TASA_FEE, 1.0)


def apuestas(e):
    """Genera (familia sin nivel, roi) para un evento."""
    out = defaultdict(list)
    # solo la línea principal de hándicaps y totales (la de precio más cercano a 0,5 una hora antes): las líneas
    # alternativas de Polymarket apenas se negocian y su «precio» es un punto medio sin libro detrás
    principal = {}
    for m in e['mercados']:
        t = tipo_de(e, m)
        if t not in CON_LINEA or not m.get('serie') or e['clase'] == 'futuro': continue
        pr = precio_en(m['serie'], -60, 240)
        if pr is None: continue
        k = (t, m.get('grupo') if 'team' in t else '')
        if k not in principal or abs(pr - 0.5) < principal[k][0]: principal[k] = (abs(pr - 0.5), m.get('id') or id(m))
    for m in e['mercados']:
        serie, g = m.get('serie') or [], m['final']
        if not serie or float(m.get('volumen') or 0) < VOL_MIN: continue
        t_ = tipo_de(e, m)
        if t_ in CON_LINEA and e['clase'] != 'futuro':
            k = (t_, m.get('grupo') if 'team' in t_ else '')
            if k not in principal or principal[k][1] != (m.get('id') or id(m)): continue
        if max(g) >= 0.99: pago = [1.0 if x >= 0.99 else 0.0 for x in g]
        elif abs(g[0] - 0.5) < 0.02 and abs(g[1] - 0.5) < 0.02: pago = [0.5, 0.5]
        else: continue
        lados = [str(x).lower() for x in m['lados']]
        tipo, r = tipo_de(e, m), tasa_fee(m)
        if e['clase'] == 'futuro':
            momentos = [('fut30', -43200, 2880), ('fut7', -10080, 2880)]
        else:
            momentos = [('previo', -5, 60), ('directo30', 30, 15), ('directo60', 60, 15), ('directo90', 90, 15)]
        tiempos = [x[0] for x in serie]
        p24 = precio_en(serie, -1440, 180, tiempos) if e['clase'] != 'futuro' else None
        for mom, t, viejo in momentos:
            p0 = precio_en(serie, t, viejo, tiempos)
            if p0 is None: continue
            if e['clase'] != 'futuro':
                # el mercado sigue abierto en el momento de apostar (cierre al menos 5 min después)
                if m.get('cierre') and m['cierre'] < e['inicio'] + 60 * t + 300: continue
                # el precio se ha movido antes de apostar (si no, es un «último precio» viejo de un mercado sin vida)
                # previo: ≥6 precios distintos en las 6 h anteriores; directo: ≥4 distintos en los 30 min anteriores
                lo, hi = bisect.bisect_left(tiempos, t - 30 if t > 0 else -360), bisect.bisect_right(tiempos, t)
                ventana = [x[1] for x in serie[lo:hi]]
                if len(set(ventana)) < (4 if t > 0 else 6): continue
            if mom == 'previo':
                c_ = CALIB[(tipo, int(p0 * 10))]; c_[0] += 1; c_[1] += p0; c_[2] += pago[0]
            for i in (0, 1):
                p = p0 if i == 0 else 1 - p0
                if not (TRAMOS[0] <= p <= TRAMOS[-1]): continue
                tramo = next(f'{TRAMOS[k]:.2f}-{TRAMOS[k+1]:.2f}' for k in range(len(TRAMOS) - 1) if p <= TRAMOS[k + 1])
                if set(lados) == {'yes', 'no'}: lado = 'si' if lados[i] == 'yes' else 'no'
                elif set(lados) == {'over', 'under'}: lado = 'mas' if lados[i] == 'over' else 'menos'
                else:
                    if abs(p - 0.5) < 1e-9: continue
                    lado = 'favorito' if p > 0.5 else 'nofavorito'
                c = p + COSTE + r[0] * (p * (1 - p)) ** r[1]
                roi = (pago[i] - c) / c
                out[(tipo, lado, tramo, mom)].append(roi)
                if mom == 'previo' and p24 is not None:
                    d = (p0 - p24) * (1 if i == 0 else -1)
                    if abs(d) > 0.05:
                        anchos = 'bajo' if p < 0.40 else ('medio' if p <= 0.60 else 'alto')
                        out[(tipo, 'sube' if d > 0 else 'baja', anchos, 'movimiento')].append(roi)
    return {k: sum(v) / len(v) for k, v in out.items()}


def estad(v):
    n = len(v)
    if n < 2: return n, 0.0, 0.0
    mu = sum(v) / n; sd = math.sqrt(sum((x - mu) ** 2 for x in v) / (n - 1)) or 1e-9
    return n, mu, mu / (sd / math.sqrt(n))


def main(ruta):
    fam = defaultdict(lambda: (array('d'), array('d')))
    cuenta, eventos = Counter(), Counter()
    with gzip.open(ruta, 'rt') as f:
        for linea in f:
            e = json.loads(linea)
            dep = e['deporte']; gr = grupo(dep)
            eventos[(gr, dep)] += 1
            for m in e['mercados']:
                cuenta[(gr, tipo_de(e, m))] += 1
                if tasa_fee(m)[0] > 0: cuenta[('_con_comision', '-')] += 1
            for k, roi in apuestas(e).items():
                for nivel in {f'liga:{dep}', f'grupo:{gr}', 'todos'}:
                    t, r = fam[(nivel,) + k]; t.append(e['inicio']); r.append(roi)
    print('=== MERCADOS CON PRECIO POR GRUPO/TIPO ===')
    for (g, t), c in sorted(cuenta.items(), key=lambda x: (x[0][0], -x[1])): print(f'  {g:12s} {t:28s} {c}')
    print('=== EVENTOS POR GRUPO/LIGA ===')
    for (g, d), c in sorted(eventos.items(), key=lambda x: -x[1])[:80]: print(f'  {g:12s} {d:16s} {c}')
    res = []
    for k, (t, r) in fam.items():
        if len(r) < N_MIN_TOTAL: continue
        orden = sorted(range(len(r)), key=lambda i: t[i]); v = [r[i] for i in orden]; n = len(v)
        a, b = n // 2, n // 2 + n // 4
        tr, ch, bl = estad(v[:a]), estad(v[a:b]), estad(v[b:])
        pasa = tr[0] >= 100 and tr[2] > 1 and ch[0] >= 40 and ch[2] > 1
        aprueba = pasa and bl[1] > 0 and bl[2] > 1.65 and bl[0] >= 80 and bl[1] <= SOSPECHA
        res.append((k, tr, ch, bl, pasa, aprueba))
    nf = len(res); cand = [x for x in res if x[4]]; apr = [x for x in res if x[5]]
    fmt = lambda s: f'n {s[0]:5d} ROI {100*s[1]:+6.1f}% z {s[2]:+5.2f}'
    nom = lambda k: ' · '.join(k)
    print(f'\n=== FAMILIAS ===\nfamilias con n≥{N_MIN_TOTAL}: {nf}')
    print(f'pasan ENTRENO+ELEGIR: {len(cand)} (por azar ~{nf * 0.1587 ** 2:.1f})')
    print(f'APRUEBAN el examen a ciegas: {len(apr)} (por azar ~{len(cand) * 0.05:.2f} de las candidatas; ~{nf * 0.1587 ** 2 * 0.05:.2f} del total)')
    sos = [x for x in res if x[4] and x[3][1] > SOSPECHA and x[3][2] > 1.65 and x[3][0] >= 80]
    print(f'SOSPECHOSAS (pasarían pero con ROI a ciegas >{100*SOSPECHA:.0f} %, no se aprueban): {len(sos)}')
    for x in sos: print('  SOSPECHOSA', nom(x[0]), '| entreno', fmt(x[1]), '| elegir', fmt(x[2]), '| CIEGO', fmt(x[3]))
    for x in apr: print('  APRUEBA', nom(x[0]), '| entreno', fmt(x[1]), '| elegir', fmt(x[2]), '| CIEGO', fmt(x[3]))
    print('\n=== 10 MEJORES A CIEGAS ENTRE LAS CANDIDATAS (pasaron entreno+elegir) ===')
    for x in sorted(cand, key=lambda x: -x[3][2])[:10]: print(' ', nom(x[0]), '| entreno', fmt(x[1]), '| elegir', fmt(x[2]), '| CIEGO', fmt(x[3]), '| APRUEBA' if x[5] else ('| SOSPECHOSA' if x[3][1] > SOSPECHA else ''))
    print('\n=== PATRONES ROBUSTOS (ROI>0 en los tres tramos, sin exigir z; informativo) ===')
    rob = [x for x in res if x[1][1] > 0 and x[2][1] > 0 and x[3][1] > 0]
    print('número:', len(rob), f'(por azar ~{nf * 0.125:.0f} si el ROI real fuera 0; menos con coste)')
    for x in sorted(rob, key=lambda x: -min(x[1][2], x[2][2], x[3][2]))[:20]: print(' ', nom(x[0]), '|', fmt(x[1]), '|', fmt(x[2]), '|', fmt(x[3]))
    print('\n=== 10 MEJORES A CIEGAS SIN FILTRO (solo informativo: elegirlas así sería trampa) ===')
    for x in sorted([x for x in res if x[3][0] >= 80], key=lambda x: -x[3][2])[:10]: print(' ', nom(x[0]), '|', fmt(x[1]), '|', fmt(x[2]), '| CIEGO', fmt(x[3]))
    print('\n=== CALIBRACIÓN PREVIA (lado 0, mercados que pasan los filtros): precio medio vs frecuencia real ===')
    for (tp, b), (n, sp, sg) in sorted(CALIB.items()):
        if n >= 200: print(f'  {tp:24s} {b/10:.1f}-{(b+1)/10:.1f} n {n:6d} precio {sp/n:.3f} real {sg/n:.3f} dif {100*(sg-sp)/n:+5.1f} pts')
    print('\n=== RESUMEN POR TIPO Y MOMENTO (nivel todos, todos los lados y tramos juntos; ROI medio por apuesta) ===')
    agg = defaultdict(list)
    for (nivel, tipo, lado, tramo, mom), (t, r) in fam.items():
        if nivel == 'todos': agg[(tipo, mom)].extend(r)
    for k, v in sorted(agg.items(), key=lambda x: -len(x[1]))[:40]:
        s = estad(v); print(f'  {k[0]:28s} {k[1]:10s} n {s[0]:7d} ROI {100*s[1]:+6.1f}%')


if __name__ == '__main__':
    main(sys.argv[1])
