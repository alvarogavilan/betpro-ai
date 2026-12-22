"""NFL viento plus: ¿se puede ampliar la regla «viento ≥10 mph → menos» (EN USO) en volumen o en ROI?
Datos (rama nfl-viento-plus-datos, workflow nfl-viento-plus): nflverse games.csv (total de CIERRE con la cuota real del «menos»,
viento MEDIDO), ERA5 (Open-Meteo archive: viento, dirección, rachas, lluvia, nieve a la hora del saque y 2 h más),
previsión archivada (historical-forecast 2022-26), previous-runs (previsión 1..6 días antes, 2021-26), eje del campo (OpenStreetMap),
ESPN core odds (apertura y cierre del total con cuotas, 2019-26).
Fases: ENTRENO 2006-2015 · ELEGIR 2016-2020 · CIEGO 2021-2026 (2026 en curso). Las familias de previsión: ELEGIR 2021/22-2023 · CIEGO 2024-26.
Uso: python3 -I analisis.py <dir_datos>"""
import sys, os, json, gzip, csv, math, statistics as st
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import f, dec, zr, txt, evaluar, resumen, FAMILIAS, VARIANTES, PASAN, APRUEBAN
D = sys.argv[1]


def jl(n):
    p = os.path.join(D, n)
    return {x['game_id']: x for x in map(json.loads, gzip.open(p, 'rt'))} if os.path.exists(p) else {}


ERA, PRE, RUN = jl('era5.jsonl.gz'), jl('prev.jsonl.gz'), jl('runs.jsonl.gz')
ORI = json.load(open(os.path.join(D, 'orient.json'))) if os.path.exists(os.path.join(D, 'orient.json')) else {}
EJE = {k: v['elegido']['rumbo'] for k, v in ORI.items() if v.get('elegido') and v['elegido']['dist'] <= 150}   # >150 m: otro campo (entrenamiento)
print('eje del campo (rumbo del eje largo, OSM):', {k: round(v) for k, v in sorted(EJE.items())})


def media(xs):
    xs = [x for x in xs if x is not None]
    return sum(xs) / len(xs) if xs else None


def met(h, pre=''):
    """resumen de 3 horas de partido: velocidad media, rachas máx., componentes a lo largo/cruzada (se rellenan luego), lluvia, nieve."""
    if not h: return None
    sp = (h.get('wind_speed_10m') or [None])[:3]; di = (h.get('wind_direction_10m') or [None])[:3]
    if media(sp) is None: return None
    u = media([s * math.sin(math.radians(d)) for s, d in zip(sp, di) if s is not None and d is not None])
    v = media([s * math.cos(math.radians(d)) for s, d in zip(sp, di) if s is not None and d is not None])
    return {'v': media(sp), 'v0': sp[0], 'ra': max([x for x in (h.get('wind_gusts_10m') or [])[:3] if x is not None] or [None]) if any(x is not None for x in (h.get('wind_gusts_10m') or [])[:3]) else None,
            'dir': (math.degrees(math.atan2(u, v)) % 360) if u is not None else None, 'vv': math.hypot(u, v) if u is not None else None,
            'll': sum(x or 0 for x in (h.get('precipitation') or [])[:3]), 'ni': sum(x or 0 for x in (h.get('snowfall') or [])[:3]),
            'tc': media((h.get('temperature_2m') or [None])[:3])}


G = []
for r in csv.DictReader(open(os.path.join(D, 'games.csv'))):
    if r['location'] != 'Home' or r['roof'] not in ('outdoors', 'open') or int(r['season']) < 2006: continue
    if f(r['total']) is None or f(r['total_line']) is None: continue
    r['T'], r['L'] = f(r['total']), f(r['total_line']); r['wm'] = f(r['wind'])
    r['e'] = met((ERA.get(r['game_id']) or {}).get('h')); r['p'] = met((PRE.get(r['game_id']) or {}).get('h'))
    ru = (RUN.get(r['game_id']) or {}).get('h') or {}
    r['dk'] = {k: (ru.get(f'wind_speed_10m_previous_day{k}') or [None])[0] for k in range(1, 7)}
    r['dk'][0] = (ru.get('wind_speed_10m') or [None])[0]
    eje = EJE.get(r['stadium_id'])
    for k in ('e', 'p'):
        m = r[k]
        if m and eje is not None and m['dir'] is not None:
            a = math.radians(m['dir'] - eje); m['al'] = abs(m['vv'] * math.cos(a)); m['cr'] = abs(m['vv'] * math.sin(a))
            m['ang'] = min(abs((m['dir'] - eje) % 180), 180 - abs((m['dir'] - eje) % 180))   # 0 = viento por el eje, 90 = cruzado
    # viento que usaría la regla: medido si existe; si no (2022-23 y 2026 en nflverse), la previsión archivada
    r['w'] = r['wm'] if r['wm'] is not None else (r['p']['v0'] if r['p'] else None)
    G.append(r)
print(f'partidos al aire libre (local, 2006-2026) con total: {len(G)} · con ERA5 {sum(1 for r in G if r["e"])} · con previsión {sum(1 for r in G if r["p"])} · con previous-runs {sum(1 for r in G if r["dk"][1] is not None)} · con eje {sum(1 for r in G if r["e"] and "al" in r["e"])}')


def U(r):
    if r['T'] == r['L']: return None
    return dec(r['under_odds']) - 1 if r['T'] < r['L'] else -1


fase = lambda r: 'E' if r['season'] <= '2015' else 'L' if r['season'] <= '2020' else 'C'
BASE = lambda r: r['w'] is not None and r['w'] >= 10
print('\n0) Regla vigente (viento ≥10 → menos; medido, o previsto si no hay medido) por fase:',
      ' · '.join(f'{ph} {txt(zr([U(r) for r in G if fase(r) == ph and BASE(r) and U(r) is not None]))}' for ph in 'ELC'))
# correlaciones
c = [(r['wm'], r['e']['v']) for r in G if r['wm'] is not None and r['e']]
if len(c) > 30: print(f'   viento medido (nflverse) vs ERA5: r {st.correlation(*zip(*c)):.2f}; medias {st.mean(a for a, b in c):.1f} vs {st.mean(b for a, b in c):.1f} mph (n {len(c)})')
c = [(r['wm'], r['p']['v0']) for r in G if r['wm'] is not None and r['p']]
if len(c) > 30: print(f'   medido vs previsto (hora del saque): r {st.correlation(*zip(*c)):.2f}; medias {st.mean(a for a, b in c):.1f} vs {st.mean(b for a, b in c):.1f} (n {len(c)})')
for k in range(0, 7):
    c = [(r['p']['v0'], r['dk'][k]) for r in G if r['p'] and r['dk'][k] is not None]
    if len(c) > 30: print(f'   previsto a −{k} días vs previsión final: r {st.correlation(*zip(*c)):.2f} (n {len(c)}); acierta ≥10 (sens/precisión) '
                          f'{sum(1 for a, b in c if a >= 10 and b >= 10) / max(1, sum(1 for a, b in c if a >= 10)):.0%}/{sum(1 for a, b in c if a >= 10 and b >= 10) / max(1, sum(1 for a, b in c if b >= 10)):.0%}')

# ---------------------------------------------------------------- 1) efecto físico del eje (residuo total − línea)
print('\n1) Física: puntos − línea de cierre según la componente del viento (ERA5) a lo largo del eje y cruzada')
X = [r for r in G if r['e'] and 'al' in r['e']]
for et, k in (('a lo largo del eje', 'al'), ('cruzada', 'cr')):
    for a, b in ((0, 4), (4, 7), (7, 10), (10, 99)):
        x = [r['T'] - r['L'] for r in X if a <= r['e'][k] < b]
        if len(x) > 20: print(f'   {et:20s} {a:2d}-{b if b < 99 else "∞":>2} mph: n {len(x):4d} · puntos − línea {st.mean(x):+.2f} · menos gana {100 * sum(v < 0 for v in x) / len(x):.1f} %')
for a, b in ((0, 30), (30, 60), (60, 91)):
    x = [r['T'] - r['L'] for r in X if r['e']['vv'] >= 8 and a <= r['e']['ang'] < b]
    if len(x) > 20: print(f'   ERA5 ≥8 mph, ángulo con el eje {a:2d}-{b:2d}°: n {len(x):4d} · puntos − línea {st.mean(x):+.2f}')
for a, b in ((0, 45), (45, 91)):
    x = [U(r) for r in X if BASE(r) and a <= r['e']['ang'] < b and U(r) is not None]
    print(f'   regla vigente con viento ERA5 a {a}-{b}° del eje: {txt(zr(x))}')


def incremento(nombre, variantes, base, datos, fase):
    """mejora de ROI: dentro de la regla vigente, ¿el subconjunto gana más que el resto? diferencia de medias (Welch)."""
    FAMILIAS[0] += 1; VARIANTES[0] += len(variantes); res = []
    for et, fn in variantes:
        out = {}
        for ph in 'ELC':
            a = [U(r) for r in datos if fase(r) == ph and base(r) and fn(r) and U(r) is not None]
            b = [U(r) for r in datos if fase(r) == ph and base(r) and fn(r) is False and U(r) is not None]
            if len(a) < 15 or len(b) < 15: out[ph] = (len(a), float('nan'), 0.0, zr(a)); continue
            d = st.mean(a) - st.mean(b); se = (st.variance(a) / len(a) + st.variance(b) / len(b)) ** .5
            out[ph] = (len(a), 100 * d, d / se if se else 0, zr(a))
        res.append((et, out))
    print(f'\n== [mejora de ROI dentro de la regla] {nombre}')
    for et, o in res:
        print(f'   {et:40s} ' + ' | '.join(f'{ph} dif {o[ph][1]:+6.1f} pp z{o[ph][2]:+.2f} (subconj. {o[ph][3][1]:+.1f}% n{o[ph][0]})' for ph in 'ELC'))
    ok = [x for x in res if x[1]['E'][2] > 1 and x[1]['L'][2] > 1]
    if not ok: print('   → ninguna pasa ENTRENO+ELEGIR'); return
    et, o = max(ok, key=lambda x: x[1]['L'][2]); PASAN.append(nombre); c = o['C']
    a = c[1] > 0 and c[2] > 1.65 and c[3][1] > 0
    print(('   ✅ MEJORA APROBADA ' if a else '   ✗ elegida, falla a ciegas: ') + f'«{et}» CIEGO dif {c[1]:+.1f} pp z{c[2]:+.2f}, subconjunto {txt(c[3])}')
    if a: APRUEBAN.append((nombre, et, round(c[3][1], 1), c[0], round(c[2], 2)))


print('\n2) Familias (cuota real de cierre del «menos», nflverse)')
E = lambda r, k: (r['e'] or {}).get(k)
# --- ROI: subconjuntos de la regla vigente
incremento('viento por el eje (ERA5) vs cruzado', [(f'ángulo con el eje <{a}°', (lambda a: lambda r: None if E(r, 'ang') is None else E(r, 'ang') < a)(a)) for a in (30, 45, 60)], BASE, G, fase)
incremento('viento cruzado (ERA5) vs por el eje', [(f'ángulo con el eje ≥{a}°', (lambda a: lambda r: None if E(r, 'ang') is None else E(r, 'ang') >= a)(a)) for a in (45, 60, 75)], BASE, G, fase)
incremento('rachas altas (ERA5) dentro de la regla', [(f'rachas ≥{g} mph', (lambda g: lambda r: None if E(r, 'ra') is None else E(r, 'ra') >= g)(g)) for g in (20, 25, 30)], BASE, G, fase)
incremento('racha/medio alto (viento racheado)', [(f'racha/medio ≥{q}', (lambda q: lambda r: None if not E(r, 'ra') or not E(r, 'v') else E(r, 'ra') / E(r, 'v') >= q)(q)) for q in (1.6, 1.8, 2.0)], BASE, G, fase)
incremento('lluvia o nieve (ERA5) dentro de la regla', [(f'lluvia ≥{p} mm/3 h o nieve', (lambda p: lambda r: None if r['e'] is None else (E(r, 'll') >= p or E(r, 'ni') > 0))(p)) for p in (0.5, 1, 2)], BASE, G, fase)
incremento('línea alta dentro de la regla', [(f'total ≥{t}', (lambda t: lambda r: r['L'] >= t)(t)) for t in (42, 44, 46)], BASE, G, fase)
incremento('viento muy fuerte dentro de la regla', [(f'viento ≥{w}', (lambda w: lambda r: r['w'] >= w)(w)) for w in (13, 15, 18)], BASE, G, fase)
incremento('frío dentro de la regla (ERA5)', [(f'≤{t} °C', (lambda t: lambda r: None if r['e'] is None else E(r, 'tc') <= t)(t)) for t in (0, 5)], BASE, G, fase)
# --- VOLUMEN: apuestas nuevas fuera de la regla (viento < 10)
NO = lambda r: r['w'] is not None and r['w'] < 10
evaluar('[volumen] viento por el eje fuera de la regla (ERA5)', [(f'componente por el eje ≥{x} y regla no salta', (lambda x: lambda r: U(r) if NO(r) and E(r, 'al') is not None and E(r, 'al') >= x else None)(x)) for x in (5, 6, 7, 8)], G, fase)
evaluar('[volumen] rachas sin viento medio (ERA5)', [(f'rachas ≥{g} y regla no salta', (lambda g: lambda r: U(r) if NO(r) and E(r, 'ra') is not None and E(r, 'ra') >= g else None)(g)) for g in (18, 20, 25)], G, fase)
evaluar('[volumen] lluvia + viento moderado (ERA5)', [(f'lluvia ≥{p} mm/3 h y viento {w}-10', (lambda p, w: lambda r: U(r) if NO(r) and r['w'] >= w and r['e'] and E(r, 'll') >= p else None)(p, w)) for p in (1, 2) for w in (5, 7)], G, fase)
evaluar('[volumen] nieve (ERA5) sin viento', [(f'nieve ≥{s} cm/3 h y regla no salta', (lambda s: lambda r: U(r) if NO(r) and r['e'] and E(r, 'ni') >= s else None)(s)) for s in (0.3, 1, 2)], G, fase)
evaluar('[volumen] umbral más bajo', [(f'viento {w}-10 mph', (lambda w: lambda r: U(r) if r['w'] is not None and w <= r['w'] < 10 else None)(w)) for w in (7, 8, 9)], G, fase)
evaluar('[volumen] ERA5 ≥ umbral cuando el medido no llega a 10', [(f'ERA5 ≥{w} y medido <10', (lambda w: lambda r: U(r) if NO(r) and r['e'] and E(r, 'v') >= w else None)(w)) for w in (8, 10, 12)], G, fase)

# ---------------------------------------------------------------- 3) antelación de la previsión (2021-26)
print('\n3) ¿Basta la previsión de días antes? «menos» al CIERRE según la previsión a −k días ≥10 mph (previous-runs)')
for k in range(0, 7):
    for ph, cond in (('2021-23', lambda r: '2021' <= r['season'] <= '2023'), ('2024-26', lambda r: r['season'] >= '2024')):
        x = [U(r) for r in G if cond(r) and r['dk'][k] is not None and r['dk'][k] >= 10 and U(r) is not None]
        print(f'   −{k} días {ph}: {txt(zr(x, 10))}', end='')
    print()

# ---------------------------------------------------------------- 4) apertura → cierre (ESPN core odds, 2023-26) y Bet365
ESP = jl('espn_odds.jsonl.gz')


def frac(s):
    try: a, b = str(s).split('/'); return 1 + float(a) / float(b)
    except Exception: return None


def am(x):
    try: return dec(float(x['american'] if isinstance(x, dict) else x), None)
    except Exception: return None


for r in G:
    r['ap'] = r['b365'] = None
    x = ESP.get(r['game_id'])
    if not x: continue
    pr = {o['provider']['name']: o for o in x['odds']}
    for n in ('ESPN BET', 'DraftKings', 'Caesars Sportsbook (New Jersey)', 'MGM', 'Unibet', 'SugarHouse'):
        o = pr.get(n)
        if not o: continue
        op, cl = o.get('open') or {}, o.get('close') or {}
        to = f((op.get('total') or {}).get('alternateDisplayValue')); tc = f((cl.get('total') or {}).get('alternateDisplayValue'))
        qo = am(op.get('under') or {}); qc = am(cl.get('under') or {})
        if to and tc and qo and qc and 25 < to < 75:
            r['ap'] = {'casa': n, 'to': to, 'tc': tc, 'qo': qo, 'qc': qc}; break
    b = ((pr.get('Bet 365') or {}).get('bettingOdds') or {}).get('teamOdds') or {}
    l, q = f((b.get('preMatchTotalHandicap') or {}).get('value')), frac((b.get('preMatchTotalUnder') or {}).get('value'))
    if l and q and 25 < l < 75: r['b365'] = (l, q)
A = [r for r in G if r['ap']]
print(f'\n4) Apertura → cierre (ESPN core: {len(A)} partidos al aire libre con apertura y cierre, casas {sorted(set(r["ap"]["casa"] for r in A))}, '
      f'temporadas {sorted(set(r["season"] for r in A))})')


def uo(r, linea, q):
    if r['T'] == linea: return None
    return q - 1 if r['T'] < linea else -1


for et, cond in (('previsto <5', lambda r: r['p'] and r['p']['v0'] < 5), ('previsto 5-10', lambda r: r['p'] and 5 <= r['p']['v0'] < 10),
                 ('previsto ≥10', lambda r: r['p'] and r['p']['v0'] >= 10), ('previsto ≥15', lambda r: r['p'] and r['p']['v0'] >= 15)):
    x = [r for r in A if cond(r)]
    if len(x) < 5: continue
    mv = [r['ap']['tc'] - r['ap']['to'] for r in x]
    a = zr([p for r in x for p in [uo(r, r['ap']['to'], r['ap']['qo'])] if p is not None], 10)
    c = zr([p for r in x for p in [uo(r, r['ap']['tc'], r['ap']['qc'])] if p is not None], 10)
    print(f'   {et:14s} n {len(x):3d} · movimiento medio {st.mean(mv):+.2f} pts (cae ≥1: {100 * sum(v <= -1 for v in mv) / len(mv):.0f} %) · menos a la APERTURA {txt(a)} · al CIERRE {txt(c)}')
print('   «menos» a la APERTURA según la previsión a −k días ≥10 (lo que se sabría al abrir la línea ~6-7 días antes es k=6):')
for k in range(0, 7):
    x = [r for r in A if r['dk'][k] is not None and r['dk'][k] >= 10]
    a = zr([p for r in x for p in [uo(r, r['ap']['to'], r['ap']['qo'])] if p is not None], 10)
    c = zr([p for r in x for p in [uo(r, r['ap']['tc'], r['ap']['qc'])] if p is not None], 10)
    print(f'     −{k} días: apertura {txt(a)} · cierre {txt(c)}')

B = [r for r in G if r['b365']]
print(f'\n5) Regla vigente a la cuota de Bet365 (ESPN guarda el total pre-partido de Bet365 2019-2024: {len(B)} partidos al aire libre)')
for w in (10, 12, 15):
    x = [p for r in B if r['w'] is not None and r['w'] >= w for p in [uo(r, r['b365'][0], r['b365'][1])] if p is not None]
    y = [U(r) for r in B if r['w'] is not None and r['w'] >= w and U(r) is not None]
    print(f'   viento ≥{w}: Bet365 {txt(zr(x))} (cuota media {st.mean(r["b365"][1] for r in B if r["w"] is not None and r["w"] >= w):.3f}) · mismos partidos con la cuota de nflverse {txt(zr(y))}')
print(f'   diferencia línea Bet365 − cierre nflverse: media {st.mean(r["b365"][0] - r["L"] for r in B):+.2f}')

# ---------------------------------------------------------------- 6) familia apostable «apertura»: previsión a −6 días ≥w → menos a la APERTURA
# ENTRENO/ELEGIR: SBR 2007-2014 / 2015-2021 con el viento MEDIDO (aproximación optimista: el viento real en vez de la previsión),
# apertura a −110. CIEGO: 2023-2026 con la previsión REAL de 6 días antes (previous-runs) y la línea y cuota REALES de apertura (ESPN).
SB = {s['game_id']: s for s in csv.DictReader(open(os.path.join(D, 'sbr_nfl.csv')))} if os.path.exists(os.path.join(D, 'sbr_nfl.csv')) else {}
FA = []
for r in G:
    s = SB.get(r['game_id'])
    if s and f(s['to_o']) and r['wm'] is not None and r['season'] <= '2021':
        FA.append({'ph': 'E' if r['season'] <= '2014' else 'L', 'w': r['wm'], 'p': uo(r, f(s['to_o']), 1.909)})
    elif r['ap'] and r['season'] >= '2023' and r['dk'][6] is not None:
        FA.append({'ph': 'C', 'w': r['dk'][6], 'p': uo(r, r['ap']['to'], r['ap']['qo'])})
FA = [x for x in FA if x['p'] is not None]
evaluar('[apertura] viento (previsto −6 días en el ciego) → menos a la línea de APERTURA', [(f'viento ≥{w}', (lambda w: lambda x: x['p'] if x['w'] >= w else None)(w)) for w in (8, 10, 12, 15)], FA, lambda x: x['ph'])
resumen()

# ---------------------------------------------------------------- 8) precio y stake (regla vigente, CIEGO 2021-26, mismos partidos)
CI = [r for r in G if fase(r) == 'C' and BASE(r) and r['T'] != r['L']]
p = sum(r['T'] < r['L'] for r in CI) / len(CI)
print(f'\n8) Precio: regla vigente CIEGO 2021-26, n {len(CI)}, acierto {100 * p:.1f} %')
for q in (1.83, 1.87, 1.91, 1.95):
    x = [(q - 1) if r['T'] < r['L'] else -1 for r in CI]; n, ro, z = zr(x)
    k = max(0.0, (p * q - 1) / (q - 1))
    print(f'   cuota {q:.2f}: ROI {ro:+.1f} % (z {z:+.2f}) · Kelly completo {100 * k:.1f} % del banco · ¼ Kelly con acierto encogido a 57 %: {100 * max(0, (0.57 * q - 1) / (q - 1)) / 4:.1f} %')
print('   todas las fases 2006-26 a cuota 1,87:', txt(zr([0.87 if r['T'] < r['L'] else -1 for r in G if BASE(r) and r['T'] != r['L']])))

# ---------------------------------------------------------------- 9) libro real 2026: ¿algún filtro pre-registrado habría quitado las perdidas?
print('\n9) Partidos 2026 con la regla (previsto/medido ≥10) y lo que dirían los filtros estudiados (ninguno aprobado):')
for r in sorted([r for r in G if r['season'] == '2026' and BASE(r)], key=lambda r: r['gameday']):
    e = r['e'] or {}
    print(f"   {r['gameday']} {r['away_team']}@{r['home_team']} línea {r['L']} total {r['T']:.0f} → {'GANA' if r['T'] < r['L'] else 'pierde' if r['T'] > r['L'] else 'nula'} · viento {r['w']:.0f}"
          f" · ERA5 {e.get('v', 0):.0f} rachas {e.get('ra') or 0:.0f} ángulo eje {e.get('ang', float('nan')):.0f}° lluvia {e.get('ll', 0):.1f} T {e.get('tc', 0):.0f} °C · −6 días {r['dk'][6] if r['dk'][6] is not None else '-'}")

# ---------------------------------------------------------------- 7) Polymarket (operaciones REALES): «menos» en partidos con viento previsto
PM = os.path.join(D, 'poly_nfl.jsonl.gz')
if os.path.exists(PM):
    import re as _re
    from datetime import datetime as _dt
    from zoneinfo import ZoneInfo as _Z
    NICK = {'cardinals': 'ARI', 'falcons': 'ATL', 'ravens': 'BAL', 'bills': 'BUF', 'panthers': 'CAR', 'bears': 'CHI', 'bengals': 'CIN', 'browns': 'CLE',
            'cowboys': 'DAL', 'broncos': 'DEN', 'lions': 'DET', 'packers': 'GB', 'texans': 'HOU', 'colts': 'IND', 'jaguars': 'JAX', 'chiefs': 'KC',
            'raiders': 'LV', 'chargers': 'LAC', 'rams': 'LA', 'dolphins': 'MIA', 'vikings': 'MIN', 'patriots': 'NE', 'saints': 'NO', 'giants': 'NYG',
            'jets': 'NYJ', 'eagles': 'PHI', 'steelers': 'PIT', '49ers': 'SF', 'seahawks': 'SEA', 'buccaneers': 'TB', 'titans': 'TEN', 'commanders': 'WAS'}
    KO = {}
    for r in G:
        t = _dt.fromisoformat(f"{r['gameday']}T{r['gametime'] or '13:00'}").replace(tzinfo=_Z('America/New_York')).timestamp()
        KO.setdefault(frozenset((r['home_team'], r['away_team'])), []).append((t, r))
    P = {}
    for x in map(json.loads, gzip.open(PM, 'rt')):
        m = _re.match(r'^(.*?) vs\.? (.*?)(?: - .*)?$', x['ev'] or '')
        if not m: continue
        par = frozenset(NICK.get(s.strip().split()[-1].lower()) for s in m.groups())
        r = next((r for t, r in KO.get(par, []) if abs(t - x['ko']) < 2 * 86400), None)
        if not r or 'Under' not in x['outcomes'] or len(x['precios_fin']) != 2: continue
        iu = x['outcomes'].index('Under'); gana = float(x['precios_fin'][iu]) > 0.5
        tr = [t for t in x['trades'] if t[0] <= x['ko'] - 1800]
        if not tr: continue
        t = max(tr, key=lambda t: t[0])
        pu = t[1] if (t[5] == 'Under' or t[4] == iu) else 1 - t[1]
        if not 0.05 < pu < 0.95: continue
        P.setdefault(x['tipo'], []).append((r, (1 / pu - 1) if gana else -1, pu))
    print('\n7) Polymarket (última operación real ≥30 min antes del saque, sin comisión) · «menos» en estadios al aire libre')
    for tipo, L in sorted(P.items()):
        print(f'   {tipo:22s} temporadas {sorted(set(r["season"] for r, _, _ in L))} · todos {txt(zr([p for _, p, _ in L], 10))}'
              + ''.join(f' · viento ≥{w} {txt(zr([p for r, p, _ in L if r["w"] is not None and r["w"] >= w], 10))}' for w in (10, 12)))
