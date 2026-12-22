"""NFL viento fino: ideas «tipo viento» todavía sin probar (22/12/2026).
 1) orientación del estadio con el eje COMPLETO (8 estadios que faltaban) y efecto físico del viento por el eje/cruzado en las patadas
 2) patadas: FG/XP con viento, reparto 1.ª/2.ª mitad, totales por equipo según el estilo (pase/carrera, patadas largas) → filtros con precio
 3) sol bajo alineado con el campo (este-oeste), niebla/visibilidad/nubes bajas → «Menos»
 4) combinados viento + frío (+ lluvia/nieve)
 5) lado contrario: calma y buen tiempo en estadios ventosos → «Más»
 6) previsión (la que se tenía) frente a viento medido/real como señal de la regla
Datos: nflverse games.csv (cierre y cuota real del «menos», viento MEDIDO), play-by-play nflverse (resumen_pbp.py), rama
nfl-viento-plus-datos (ERA5, previsión archivada, previous-runs, eje OSM 19 estadios), rama nfl-viento-fino-datos (eje de 8 estadios
más, nubes/radiación ERA5, visibilidad/weather_code previsión archivada).
Fases: ENTRENO 2006-2015 · ELEGIR 2016-2020 · CIEGO 2021-2026. ROI a cuota fija 1,87 (la de la regla) y 1,95, y a la real de cierre.
Pasa si ENTRENO y ELEGIR z > 1 (a 1,87); aprueba si además CIEGO ROI > 0 y z > 1,65.
Uso: python3 -I analisis.py <dir_datos> (games.csv, era5/prev/runs.jsonl.gz, orient.json, orient2.json, cielo/vis.jsonl.gz, pbp_resumen.csv)"""
import sys, os, json, gzip, csv, math, statistics as st
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
D = sys.argv[1]
NY, UTC = ZoneInfo('America/New_York'), ZoneInfo('UTC')
FAM, VAR, PASAN, APRUEBAN = [0], [0], [], []


def f(x):
    try:
        v = float(x); return None if math.isnan(v) else v
    except Exception: return None


def dec(am):
    a = f(am)
    if a is None or a == 0: return None
    return 1 + (a / 100 if a > 0 else 100 / -a)


def zr(x, nmin=15):
    n = len(x)
    if n < nmin: return n, float('nan'), 0.0
    mu = sum(x) / n; sd = (sum((v - mu) ** 2 for v in x) / (n - 1)) ** .5
    return n, 100 * mu, (mu / sd * math.sqrt(n) if sd else 0.0)


def txt(t): return f'{t[1]:+6.1f}% n{t[0]:4d} z{t[2]:+.2f}'


def jl(n):
    p = os.path.join(D, n)
    return {x['game_id']: x for x in map(json.loads, gzip.open(p, 'rt'))} if os.path.exists(p) else {}


def media(xs):
    xs = [x for x in xs if x is not None]
    return sum(xs) / len(xs) if xs else None


ERA, PRE, RUN, CIE, VIS, MET = jl('era5.jsonl.gz'), jl('prev.jsonl.gz'), jl('runs.jsonl.gz'), jl('cielo.jsonl.gz'), jl('vis.jsonl.gz'), jl('metar.jsonl.gz')
# ---------------------------------------------------------------- eje del campo
EJE = {}
p = os.path.join(D, 'orient.json')
if os.path.exists(p):
    EJE = {k: v['elegido']['rumbo'] for k, v in json.load(open(p)).items() if v.get('elegido') and v['elegido']['dist'] <= 150}
p = os.path.join(D, 'orient2.json')
if os.path.exists(p):
    for k, v in json.load(open(p)).items():
        c = [x for x in v['candidatos'] if x['tags'].get('leisure') == 'pitch' and 95 <= x['largo'] <= 150 and 45 <= x['ancho'] <= 85 and x['dist'] <= 150]
        c.sort(key=lambda x: (x['tags'].get('sport') not in ('american_football', 'soccer;american_football', 'american_football;soccer', 'football'), x['dist']))
        if c: EJE[k] = c[0]['rumbo']
print('eje del campo (rumbo del eje largo desde el norte, OSM):', {k: round(v) for k, v in sorted(EJE.items())})
EST = {'BAL00': (39.2780, -76.6227), 'BOS00': (42.0909, -71.2643), 'BUF00': (42.7738, -78.7870), 'CAR00': (35.2258, -80.8528),
       'CHI98': (41.8623, -87.6167), 'CIN00': (39.0955, -84.5161), 'CLE00': (41.5061, -81.6995), 'DEN00': (39.7439, -105.0201),
       'GNB00': (44.5013, -88.0622), 'JAX00': (30.3239, -81.6373), 'KAN00': (39.0489, -94.4839), 'LAX97': (33.8644, -118.2611),
       'LAX99': (34.0141, -118.2879), 'MIA00': (25.9580, -80.2389), 'MIN98': (44.9765, -93.2246), 'NAS00': (36.1665, -86.7713),
       'NYC00': (40.8124, -74.0768), 'NYC01': (40.8135, -74.0745), 'OAK00': (37.7516, -122.2005), 'PHI00': (39.9008, -75.1675),
       'PIT00': (40.4468, -80.0158), 'SDG00': (32.7831, -117.1196), 'SEA00': (47.5952, -122.3316), 'SFO00': (37.7136, -122.3863),
       'SFO01': (37.4030, -121.9700), 'TAM00': (27.9759, -82.5033), 'WAS00': (38.9078, -76.8645)}


def sol(lat, lon, t):
    """elevación y azimut del sol (grados) para un instante UTC (fórmula NOAA simplificada, error < 1°)."""
    n = (t - datetime(2000, 1, 1, 12, tzinfo=UTC)).total_seconds() / 86400
    L = (280.46 + 0.9856474 * n) % 360; g = math.radians((357.528 + 0.9856003 * n) % 360)
    lam = math.radians(L + 1.915 * math.sin(g) + 0.020 * math.sin(2 * g)); eps = math.radians(23.439 - 4e-7 * n)
    ra = math.atan2(math.cos(eps) * math.sin(lam), math.cos(lam)); de = math.asin(math.sin(eps) * math.sin(lam))
    gmst = (18.697374558 + 24.06570982441908 * n) % 24; ha = math.radians(gmst * 15 + lon) - ra
    la = math.radians(lat)
    el = math.asin(math.sin(la) * math.sin(de) + math.cos(la) * math.cos(de) * math.cos(ha))
    az = math.atan2(-math.sin(ha), math.tan(de) * math.cos(la) - math.sin(la) * math.cos(ha))
    return math.degrees(el), math.degrees(az) % 360


def met(h):
    if not h: return None
    sp = (h.get('wind_speed_10m') or [None])[:3]; di = (h.get('wind_direction_10m') or [None])[:3]
    if media(sp) is None: return None
    u = media([s * math.sin(math.radians(d)) for s, d in zip(sp, di) if s is not None and d is not None])
    v = media([s * math.cos(math.radians(d)) for s, d in zip(sp, di) if s is not None and d is not None])
    return {'v': media(sp), 'v0': sp[0], 'dir': (math.degrees(math.atan2(u, v)) % 360) if u is not None else None,
            'vv': math.hypot(u, v) if u is not None else None,
            'll': sum(x or 0 for x in (h.get('precipitation') or [])[:3]), 'ni': sum(x or 0 for x in (h.get('snowfall') or [])[:3]),
            'tc': media((h.get('temperature_2m') or [None])[:3])}


# ---------------------------------------------------------------- play-by-play: estilo previo de cada equipo (sin mirar el partido)
PBP = {r['game_id']: {k: f(v) if k != 'game_id' else v for k, v in r.items()} for r in csv.DictReader(open(os.path.join(D, 'pbp_resumen.csv')))}
GAMES = sorted(csv.DictReader(open(os.path.join(D, 'games.csv'))), key=lambda r: (r['gameday'], r['gametime']))
HIST = {}                                     # equipo → lista de (pase, carrera, fga, fga45+) de sus partidos previos
ESTILO, LIGA = {}, {}
for r in GAMES:
    b = PBP.get(r['game_id'])
    for lado in ('home', 'away'):
        t = r[f'{lado}_team']; h = HIST.setdefault(t, [])[-16:]
        if len(h) >= 8:
            pa, ca = sum(x[0] for x in h), sum(x[1] for x in h); fa, fl = sum(x[2] for x in h), sum(x[3] for x in h)
            v = {'pase': pa / max(1, pa + ca), 'larga': fl / max(1, fa)}
            ac = LIGA.setdefault(r['season'], {'pase': [], 'larga': []})
            # relativo a la liga en la misma temporada (solo valores ya conocidos): el pase y las patadas largas suben con los años
            if len(ac['pase']) >= 20:
                v['pase_r'] = v['pase'] - st.mean(ac['pase']); v['larga_r'] = v['larga'] - st.mean(ac['larga'])
            ac['pase'].append(v['pase']); ac['larga'].append(v['larga'])
            ESTILO[(r['game_id'], lado)] = v
    if b:
        for lado in ('home', 'away'):
            HIST[r[f'{lado}_team']].append((b[f'pase_{lado}'], b[f'carrera_{lado}'], b[f'fga_{lado}'], b[f'fga50_{lado}'] + 0.5 * b[f'fga40_{lado}']))

G = []
for r in GAMES:
    if r['location'] != 'Home' or r['roof'] not in ('outdoors', 'open') or int(r['season']) < 2006: continue
    if f(r['total']) is None or f(r['total_line']) is None: continue
    r['T'], r['L'] = f(r['total']), f(r['total_line']); r['wm'] = f(r['wind']); r['tf'] = f(r['temp'])
    r['e'] = met((ERA.get(r['game_id']) or {}).get('h')); r['p'] = met((PRE.get(r['game_id']) or {}).get('h'))
    ru = (RUN.get(r['game_id']) or {}).get('h') or {}
    r['d1'] = (ru.get('wind_speed_10m_previous_day1') or [None])[0]; r['d2'] = (ru.get('wind_speed_10m_previous_day2') or [None])[0]
    r['w'] = r['wm'] if r['wm'] is not None else (r['p']['v0'] if r['p'] else None)
    r['t0'] = datetime.fromisoformat(f"{r['gameday']}T{r['gametime'] or '13:00'}").replace(tzinfo=NY).astimezone(UTC)
    eje = EJE.get(r['stadium_id']); r['eje'] = eje
    m = r['e']
    if m and eje is not None and m['dir'] is not None:
        a = math.radians(m['dir'] - eje); m['al'] = abs(m['vv'] * math.cos(a)); m['cr'] = abs(m['vv'] * math.sin(a))
        m['ang'] = min(abs((m['dir'] - eje) % 180), 180 - abs((m['dir'] - eje) % 180))
    ci = (CIE.get(r['game_id']) or {}).get('h')
    r['c'] = None
    if ci:
        r['c'] = {'nub': media(ci['cloud_cover'][:3]), 'baja': media(ci['cloud_cover_low'][:3]), 'dir': media(ci['direct_radiation'][:3]),
                  'hr': media(ci['relative_humidity_2m'][:3]),
                  'dpd': media([a - b for a, b in zip(ci['temperature_2m'][:3], ci['dew_point_2m'][:3]) if a is not None and b is not None])}
    # METAR del aeropuerto más cercano (IEM), del saque a +3 h: sustituye a las nubes/visibilidad de Open-Meteo (no respondió)
    ob = [x for x in (MET.get(r['game_id']) or {}).get('obs', []) if r['t0'] <= datetime.fromisoformat(x['valid'].replace(' ', 'T')).replace(tzinfo=UTC) <= r['t0'] + timedelta(hours=3)]
    if ob and r['c'] is None:
        vs = [f(x['vsby']) for x in ob if f(x['vsby']) is not None]
        cub = {'CLR': 0, 'SKC': 0, 'NSC': 0, 'FEW': 20, 'SCT': 45, 'BKN': 75, 'OVC': 100, 'VV': 100}
        nub = [max([cub.get(x[f'skyc{i}'], 0) for i in (1, 2, 3)]) for x in ob]
        techo = [min([f(x[f'skyl{i}']) for i in (1, 2, 3) if x[f'skyc{i}'] in ('BKN', 'OVC', 'VV') and f(x[f'skyl{i}']) is not None] or [99999]) for x in ob]
        dp = [(f(x['tmpf']) - f(x['dwpf'])) / 1.8 for x in ob if f(x['tmpf']) is not None and f(x['dwpf']) is not None]
        r['c'] = {'nub': media(nub), 'baja': 100 * sum(1 for t in techo if t < 1500) / len(techo), 'dpd': media(dp), 'hr': None,
                  'vis': min(vs) if vs else None, 'niebla': any(('FG' in (x['wxcodes'] or '')) for x in ob),
                  'neblina': any(('BR' in (x['wxcodes'] or '') or 'FG' in (x['wxcodes'] or '')) for x in ob)}
    vi = (VIS.get(r['game_id']) or {}).get('h')
    r['vi'] = None
    if vi:
        r['vi'] = {'vis': min([x for x in vi['visibility'][:3] if x is not None] or [None]) if any(x is not None for x in vi['visibility'][:3]) else None,
                   'baja': media(vi['cloud_cover_low'][:3]), 'niebla': any(x in (45, 48) for x in vi['weather_code'][:3] if x is not None),
                   'wc': vi['weather_code'][:3]}
    if r['stadium_id'] in EST:
        lat, lon = EST[r['stadium_id']]
        # sol durante el partido: muestras cada 20 min en las 3,3 h de juego
        S = [sol(lat, lon, r['t0'] + timedelta(minutes=20 * k)) for k in range(11)]
        r['sol'] = S
    else: r['sol'] = None
    G.append(r)
print(f'partidos al aire libre 2006-26 con total: {len(G)} · ERA5 {sum(1 for r in G if r["e"])} · con eje {sum(1 for r in G if r["e"] and "al" in r["e"])} · '
      f'nubes ERA5 {sum(1 for r in G if r["c"])} · visibilidad prevista {sum(1 for r in G if r["vi"])} · pbp {sum(1 for r in G if r["game_id"] in PBP)}')


def U(r, c=1.87):
    if r['T'] == r['L']: return None
    if c == 'real':
        c = dec(r['under_odds'])
        if c is None: return None
    return c - 1 if r['T'] < r['L'] else -1


def O(r, c=1.87):
    if r['T'] == r['L']: return None
    if c == 'real':
        c = dec(r['over_odds'])
        if c is None: return None
    return c - 1 if r['T'] > r['L'] else -1


fase = lambda r: 'E' if r['season'] <= '2015' else 'L' if r['season'] <= '2020' else 'C'
BASE = lambda r: r['w'] is not None and r['w'] >= 10


def evaluar(nombre, variantes, lado=U):
    """familia de apuestas: variante = (etiqueta, filtro). Elige con ENTRENO+ELEGIR (z>1 a 1,87) y mira CIEGO."""
    FAM[0] += 1; VAR[0] += len(variantes); res = []
    for et, fn in variantes:
        o = {}
        for ph in 'ELC':
            S = [r for r in G if fase(r) == ph and fn(r)]
            o[ph] = {c: zr([x for x in (lado(r, c) for r in S) if x is not None]) for c in (1.87, 1.95, 'real')}
        res.append((et, o))
    print(f'\n== {nombre}')
    for et, o in res:
        print(f'   {et:46s} ' + ' | '.join(f'{ph} {txt(o[ph][1.87])}' for ph in 'ELC') + f' | CIEGO a 1,95 {o["C"][1.95][1]:+.1f}% · real {o["C"]["real"][1]:+.1f}%')
    ok = [x for x in res if x[1]['E'][1.87][2] > 1 and x[1]['L'][1.87][2] > 1]
    if not ok: print('   → ninguna pasa ENTRENO+ELEGIR'); return None
    et, o = max(ok, key=lambda x: x[1]['L'][1.87][2]); PASAN.append(nombre); c = o['C'][1.87]
    a = c[1] > 0 and c[2] > 1.65
    print(('   ✅ APRUEBA ' if a else '   ✗ elegida, falla a ciegas: ') + f'«{et}» CIEGO {txt(c)} (1,95: {o["C"][1.95][1]:+.1f}%)' + ('  (⚠ >30 %: sospechoso)' if a and c[1] > 30 else ''))
    if a: APRUEBAN.append((nombre, et, round(c[1], 1), c[0], round(c[2], 2)))
    return et, o


def incremento(nombre, variantes, base=BASE):
    """dentro de la regla vigente, ¿el subconjunto gana más que el resto? (diferencia de medias a 1,87, Welch)."""
    FAM[0] += 1; VAR[0] += len(variantes); res = []
    for et, fn in variantes:
        o = {}
        for ph in 'ELC':
            a = [U(r) for r in G if fase(r) == ph and base(r) and fn(r) is True and U(r) is not None]
            b = [U(r) for r in G if fase(r) == ph and base(r) and fn(r) is False and U(r) is not None]
            if len(a) < 12 or len(b) < 12: o[ph] = (len(a), float('nan'), 0.0, zr(a, 5)); continue
            d = st.mean(a) - st.mean(b); se = (st.variance(a) / len(a) + st.variance(b) / len(b)) ** .5
            o[ph] = (len(a), 100 * d, d / se if se else 0, zr(a, 5))
        res.append((et, o))
    print(f'\n== [mejora dentro de la regla ≥10] {nombre}')
    for et, o in res:
        print(f'   {et:46s} ' + ' | '.join(f'{ph} dif {o[ph][1]:+6.1f} pp z{o[ph][2]:+.2f} (sub {o[ph][3][1]:+.1f}% n{o[ph][0]})' for ph in 'ELC'))
    ok = [x for x in res if x[1]['E'][2] > 1 and x[1]['L'][2] > 1]
    if not ok: print('   → ninguna pasa ENTRENO+ELEGIR'); return
    et, o = max(ok, key=lambda x: x[1]['L'][2]); PASAN.append(nombre); c = o['C']
    a = c[1] > 0 and c[2] > 1.65 and c[3][1] > 0
    print(('   ✅ MEJORA APROBADA ' if a else '   ✗ elegida, falla a ciegas: ') + f'«{et}» CIEGO dif {c[1]:+.1f} pp z{c[2]:+.2f}, subconjunto {txt(c[3])}')
    if a: APRUEBAN.append((nombre, et, round(c[3][1], 1), c[0], round(c[2], 2)))


E = lambda r, k: (r['e'] or {}).get(k)
print('\n0) Regla vigente (viento ≥10 → Menos):', ' · '.join(f'{ph} {txt(zr([x for x in (U(r) for r in G if fase(r) == ph and BASE(r)) if x is not None]))}' for ph in 'ELC'))
cie = [r for r in G if fase(r) == 'C']; anios = len({r['season'] for r in cie})

# ================================================================ 1) orientación con el eje completo
print('\n1) ORIENTACIÓN (eje OSM de', len(EJE), 'estadios). Partidos con eje y ERA5:', sum(1 for r in G if E(r, 'ang') is not None))
for et, k in (('por el eje', 'al'), ('cruzada', 'cr')):
    for a, b in ((0, 4), (4, 7), (7, 10), (10, 99)):
        x = [r['T'] - r['L'] for r in G if E(r, k) is not None and a <= E(r, k) < b]
        if len(x) > 20: print(f'   componente {et:10s} {a:2d}-{b:2d} mph: n {len(x):4d} · puntos − línea {st.mean(x):+.2f}')
# patadas según el ángulo (pbp): % de FG ≥40 anotados con ERA5 ≥10 por el eje vs cruzado
for et, cond in (('ERA5 <6 (calma)', lambda r: E(r, 'v') is not None and E(r, 'v') < 6),
                 ('ERA5 ≥10, ángulo <30° (por el eje)', lambda r: E(r, 'v') is not None and E(r, 'v') >= 10 and E(r, 'ang') is not None and E(r, 'ang') < 30),
                 ('ERA5 ≥10, ángulo 30-60°', lambda r: E(r, 'v') is not None and E(r, 'v') >= 10 and E(r, 'ang') is not None and 30 <= E(r, 'ang') < 60),
                 ('ERA5 ≥10, ángulo ≥60° (cruzado)', lambda r: E(r, 'v') is not None and E(r, 'v') >= 10 and E(r, 'ang') is not None and E(r, 'ang') >= 60)):
    S = [PBP[r['game_id']] for r in G if r['game_id'] in PBP and cond(r)]
    if not S: continue
    s = lambda k: sum(x[f'{k}_home'] + x[f'{k}_away'] for x in S)
    print(f'   {et:36s} n {len(S):4d} · FG <40 {s("fgm0") / max(1, s("fga0")):.1%} · FG 40-49 {s("fgm40") / max(1, s("fga40")):.1%} · FG 50+ {s("fgm50") / max(1, s("fga50")):.1%} '
          f'(intentos 50+/partido {s("fga50") / len(S):.2f}) · XP {s("xpm") / max(1, s("xpa")):.1%}')
incremento('viento por el eje vs cruzado (eje completo, mismas variantes que viento plus)',
           [(f'ángulo con el eje <{a}°', (lambda a: lambda r: None if E(r, 'ang') is None else E(r, 'ang') < a)(a)) for a in (30, 45, 60)] +
           [(f'ángulo con el eje ≥{a}°', (lambda a: lambda r: None if E(r, 'ang') is None else E(r, 'ang') >= a)(a)) for a in (45, 60, 75)])

# ================================================================ 2) patadas, mitades y equipos
print('\n2) PATADAS Y MITADES (pbp nflverse, viento MEDIDO; puntos reales)')
H1F = {}
for ph in 'ELC':
    x = [(PBP[r['game_id']]['h1_home'] + PBP[r['game_id']]['h1_away']) / r['L'] for r in G if r['game_id'] in PBP and fase(r) == ph and r['w'] is not None and r['w'] < 5]
    H1F[ph] = st.mean(x)
print('   reparto 1.ª parte en calma (<5 mph) por fase: ' + ' · '.join(f'{ph} {H1F[ph]:.3f}×línea' for ph in 'ELC'))
for a, b in ((0, 5), (5, 10), (10, 15), (15, 20), (20, 99)):
    S = [(r, PBP[r['game_id']]) for r in G if r['game_id'] in PBP and r['w'] is not None and a <= r['w'] < b]
    if len(S) < 20: continue
    h1 = st.mean(p['h1_home'] + p['h1_away'] - H1F[fase(r)] * r['L'] for r, p in S)
    h2 = st.mean((r['T'] - p['h1_home'] - p['h1_away']) - (1 - H1F[fase(r)]) * r['L'] for r, p in S)
    k = lambda c: st.mean(p[f'{c}_home'] + p[f'{c}_away'] for r, p in S)
    fgp = sum(p['fgm_home'] + p['fgm_away'] for r, p in S) / max(1, sum(p['fga_home'] + p['fga_away'] for r, p in S))
    xpp = sum(p['xpm_home'] + p['xpm_away'] for r, p in S) / max(1, sum(p['xpa_home'] + p['xpa_away'] for r, p in S))
    print(f'   viento {a:2d}-{b:2d}: n {len(S):4d} · 1.ª parte − esperado {h1:+.2f} · 2.ª parte − esperado {h2:+.2f} · FGA {k("fga"):.2f} FG% {fgp:.1%} '
          f'· FG 50+ intentados {k("fga50"):.2f} · XP% {xpp:.1%} · TD {k("td"):.2f} · despejes {k("punt"):.2f} · pts de patada {st.mean(3 * (p["fgm_home"] + p["fgm_away"]) + p["xpm_home"] + p["xpm_away"] for r, p in S):.1f}')
# total por equipo: puntos − total implícito (línea/2 ∓ hándicap/2) según estilo previo
print('   total por equipo (puntos − implícito) con viento ≥10 frente a <5, por estilo previo (16 partidos):')
for et, k, cortes in (('pase (cuota de jugadas de pase)', 'pase', (0.0, 0.56, 0.60, 1.0)), ('patadas largas (FGA 45+ ponderado)', 'larga', (0.0, 0.18, 0.26, 1.0))):
    for i in range(3):
        a, b = cortes[i], cortes[i + 1]; out = []
        for cond in (lambda r: r['w'] is not None and r['w'] < 5, lambda r: BASE(r)):
            x = []
            for r in G:
                if not cond(r) or r['game_id'] not in PBP or f(r['spread_line']) is None: continue
                for lado, sg in (('home', 1), ('away', -1)):
                    es = ESTILO.get((r['game_id'], lado))
                    if not es or not (a <= es[k] < b): continue
                    imp = r['L'] / 2 + sg * f(r['spread_line']) / 2
                    x.append(PBP[r['game_id']][f'fin_{lado}'] - imp)
            out.append((len(x), st.mean(x) if x else float('nan')))
        print(f'     {et:36s} {a:.2f}-{b:.2f}: calma n {out[0][0]:4d} {out[0][1]:+.2f} · viento≥10 n {out[1][0]:4d} {out[1][1]:+.2f} · diferencia {out[1][1] - out[0][1]:+.2f}')
# con precio: el total del partido (cuota real) filtrado por estilo de los DOS equipos
P2 = lambda r, k: [ESTILO.get((r['game_id'], l), {}).get(k) for l in ('home', 'away')]
incremento('los dos equipos con mucho pase previo (pbp)', [(f'pase de ambos ≥{u:.2f}', (lambda u: lambda r: None if None in P2(r, 'pase') else min(P2(r, 'pase')) >= u)(u)) for u in (0.56, 0.58, 0.60)] +
           [(f'pase medio ≥{u:.2f}', (lambda u: lambda r: None if None in P2(r, 'pase') else sum(P2(r, 'pase')) / 2 >= u)(u)) for u in (0.58, 0.60)])
incremento('equipos que dependen de patadas largas', [(f'FGA 45+ ponderado medio ≥{u:.2f}', (lambda u: lambda r: None if None in P2(r, 'larga') else sum(P2(r, 'larga')) / 2 >= u)(u)) for u in (0.22, 0.26, 0.30)])
incremento('pase RELATIVO a la liga de la temporada (corrige la deriva de v1)', [(f'pase relativo medio ≥{u:+.2f}', (lambda u: lambda r: None if None in P2(r, 'pase_r') else sum(P2(r, 'pase_r')) / 2 >= u)(u)) for u in (0.0, 0.02, 0.04)])
incremento('patadas largas RELATIVAS a la liga', [(f'FGA 45+ relativo medio ≥{u:+.2f}', (lambda u: lambda r: None if None in P2(r, 'larga_r') else sum(P2(r, 'larga_r')) / 2 >= u)(u)) for u in (0.0, 0.03, 0.06)])
# total por equipo con línea APROXIMADA (implícita del hándicap y el total: sin precio real, solo hipótesis)
def tt(r, lado):
    imp = r['L'] / 2 + (1 if lado == 'home' else -1) * f(r['spread_line']) / 2
    lin = math.floor(imp) + 0.5
    pts = PBP[r['game_id']][f'fin_{lado}']
    return 0.87 if pts < lin else -1
def TT(cond):
    def g(r, c=1.87):
        if r['game_id'] not in PBP or f(r['spread_line']) is None: return None
        xs = [tt(r, l) for l in ('home', 'away') if cond(r, l)]
        return xs[0] if len(xs) == 1 else (sum(xs) / 2 if xs else None)
    return g
PR_ = lambda u: lambda r, l: BASE(r) and (ESTILO.get((r['game_id'], l)) or {}).get('pase_r') is not None and ESTILO[(r['game_id'], l)]['pase_r'] >= u
print('\n   [sin precio real] Menos del total del EQUIPO de mucho pase con viento ≥10, línea aproximada = implícita redondeada a ,5 y cuota supuesta 1,87:')
for u in (0.0, 0.02, 0.04):
    print(f'     pase relativo ≥{u:+.2f}: ' + ' · '.join(f'{ph} {txt(zr([x for x in (TT(PR_(u))(r) for r in G if fase(r) == ph) if x is not None]))}' for ph in 'ELC'))
print('     contraste, todos los equipos con viento ≥10: ' + ' · '.join(f'{ph} {txt(zr([x for x in (TT(lambda r, l: BASE(r))(r) for r in G if fase(r) == ph) if x is not None]))}' for ph in 'ELC'))
# 1.ª vs 2.ª parte: diferencia frente a la calma por fase
print('\n   efecto del viento ≥10 frente a calma <5 (puntos reales − esperado) por mitad y fase:')
for ph in 'ELC':
    out = []
    for k in ('h1', 'h2'):
        def res(r):
            p = PBP[r['game_id']]; h1 = p['h1_home'] + p['h1_away']
            return (h1 - H1F[ph] * r['L']) if k == 'h1' else ((r['T'] - h1) - (1 - H1F[ph]) * r['L'])
        a = [res(r) for r in G if fase(r) == ph and r['game_id'] in PBP and BASE(r)]
        b = [res(r) for r in G if fase(r) == ph and r['game_id'] in PBP and r['w'] is not None and r['w'] < 5]
        d = st.mean(a) - st.mean(b); se = (st.variance(a) / len(a) + st.variance(b) / len(b)) ** .5
        out.append(f'{k} {d:+.2f} pts (z {d / se:+.1f})')
    print(f'     {ph}: ' + ' · '.join(out) + f' · n viento {len(a)} / calma {len(b)}')
evaluar('[volumen] viento 7-9,9 y los dos equipos de pase', [(f'viento 7-9,9 y pase de ambos ≥{u:.2f}', (lambda u: lambda r: r['w'] is not None and 7 <= r['w'] < 10 and None not in P2(r, 'pase') and min(P2(r, 'pase')) >= u)(u)) for u in (0.56, 0.58, 0.60)])

# ================================================================ 3) sol bajo y niebla
print('\n3) SOL BAJO, NUBES BAJAS Y NIEBLA')


def sol_eje(r, elev_max=15, tol=25, cielo_max=40):
    """minutos de juego con el sol bajo (0 < elev < elev_max) dentro de ±tol del eje del campo (deslumbra a un lado) y cielo despejado."""
    if r['sol'] is None or r['eje'] is None or r['c'] is None or r['c']['nub'] is None: return None
    n = 0
    for el, az in r['sol']:
        if 0 < el < elev_max:
            d = min(abs((az - r['eje']) % 180), 180 - abs((az - r['eje']) % 180))
            if d <= tol: n += 1
    return n * 20 if r['c']['nub'] <= cielo_max else 0


x = [r for r in G if sol_eje(r) is not None]
print(f'   partidos con eje, nubes y sol calculado: {len(x)} · con ≥40 min de sol bajo por el eje y cielo despejado: {sum(1 for r in x if sol_eje(r) >= 40)}')
for et, cond in (('sin sol bajo por el eje', lambda r: sol_eje(r) == 0), ('20-39 min', lambda r: 20 <= sol_eje(r) < 40), ('≥40 min', lambda r: sol_eje(r) >= 40), ('≥60 min', lambda r: sol_eje(r) >= 60)):
    y = [r['T'] - r['L'] for r in x if cond(r)]
    if len(y) > 10: print(f'   {et:26s} n {len(y):4d} · puntos − línea {st.mean(y):+.2f} · menos gana {sum(1 for v in y if v < 0) / len(y):.1%}')
evaluar('[volumen] sol bajo alineado con el campo y cielo despejado → Menos',
        [(f'≥{m} min sol <{e}° a ±{t}° del eje', (lambda m, e, t: lambda r: (sol_eje(r, e, t) or 0) >= m)(m, e, t)) for m, e, t in ((40, 15, 25), (60, 15, 25), (40, 10, 20), (40, 20, 30))])
C = lambda r, k: (r['c'] or {}).get(k)
for et, cond in (('METAR visibilidad <1 mi', lambda r: C(r, 'vis') is not None and C(r, 'vis') < 1), ('METAR visibilidad <3 mi', lambda r: C(r, 'vis') is not None and C(r, 'vis') < 3),
                 ('METAR niebla (FG)', lambda r: bool(C(r, 'niebla'))), ('METAR niebla o neblina (FG/BR)', lambda r: bool(C(r, 'neblina'))),
                 ('METAR techo <1.500 ft todo el partido', lambda r: C(r, 'baja') is not None and C(r, 'baja') >= 99), ('METAR cielo despejado (nubes ≤20)', lambda r: C(r, 'nub') is not None and C(r, 'nub') <= 20)):
    y = [r['T'] - r['L'] for r in G if cond(r)]
    if len(y) > 10: print(f'   {et:38s} n {len(y):4d} · puntos − línea {st.mean(y):+.2f} · menos gana {sum(1 for v in y if v < 0) / len(y):.1%}')
evaluar('[volumen] niebla / visibilidad / techo bajo (METAR) sin viento → Menos',
        [('visibilidad <3 mi y viento <10', lambda r: C(r, 'vis') is not None and C(r, 'vis') < 3 and not BASE(r)),
         ('visibilidad <1 mi y viento <10', lambda r: C(r, 'vis') is not None and C(r, 'vis') < 1 and not BASE(r)),
         ('niebla/neblina y viento <10', lambda r: bool(C(r, 'neblina')) and not BASE(r)),
         ('techo <1.500 ft todo el partido y viento <10', lambda r: C(r, 'baja') is not None and C(r, 'baja') >= 99 and not BASE(r))])
incremento('niebla / visibilidad / techo bajo dentro de la regla', [
    ('visibilidad <3 mi', lambda r: None if C(r, 'vis') is None else C(r, 'vis') < 3),
    ('techo <1.500 ft todo el partido', lambda r: None if C(r, 'baja') is None else C(r, 'baja') >= 99)])
if 0:
  for et, cond in (('nubes bajas <20 %', lambda r: C(r, 'baja') is not None and C(r, 'baja') < 20), ('nubes bajas 20-80 %', lambda r: C(r, 'baja') is not None and 20 <= C(r, 'baja') < 80),
                 ('nubes bajas ≥80 %', lambda r: C(r, 'baja') is not None and C(r, 'baja') >= 80), ('T − rocío ≤1 °C (niebla/neblina)', lambda r: C(r, 'dpd') is not None and C(r, 'dpd') <= 1),
                 ('HR ≥95 %', lambda r: C(r, 'hr') is not None and C(r, 'hr') >= 95)):
    y = [r['T'] - r['L'] for r in G if cond(r)]
    if len(y) > 10: print(f'   {et:32s} n {len(y):4d} · puntos − línea {st.mean(y):+.2f} · menos gana {sum(1 for v in y if v < 0) / len(y):.1%}')
if 0: evaluar('x',
        [('nubes bajas ≥90 % y viento <10', lambda r: C(r, 'baja') is not None and C(r, 'baja') >= 90 and not BASE(r)),
         ('T − rocío ≤1 °C y viento <10', lambda r: C(r, 'dpd') is not None and C(r, 'dpd') <= 1 and not BASE(r)),
         ('T − rocío ≤0,5 °C y viento <10', lambda r: C(r, 'dpd') is not None and C(r, 'dpd') <= 0.5 and not BASE(r)),
         ('HR ≥97 % y viento <10', lambda r: C(r, 'hr') is not None and C(r, 'hr') >= 97 and not BASE(r))])
V = [r for r in G if r['vi'] and r['vi']['vis'] is not None]
print(f'   visibilidad PREVISTA (historical-forecast 2022-26, solo ciego, sin ENTRENO/ELEGIR): n {len(V)}')
for et, cond in (('visibilidad <1 km', lambda r: r['vi']['vis'] < 1000), ('visibilidad <5 km', lambda r: r['vi']['vis'] < 5000), ('código niebla 45/48', lambda r: r['vi']['niebla']),
                 ('nubes bajas previstas ≥90 %', lambda r: (r['vi']['baja'] or 0) >= 90), ('visibilidad ≥20 km', lambda r: r['vi']['vis'] >= 20000)):
    S = [r for r in V if cond(r)]
    y = [r['T'] - r['L'] for r in S]
    if len(y) >= 5: print(f'   {et:30s} n {len(y):4d} · puntos − línea {st.mean(y):+.2f} · Menos a 1,87 {txt(zr([x for x in (U(r) for r in S) if x is not None], 5))} · sin viento ≥10: {txt(zr([x for x in (U(r) for r in S if not BASE(r)) if x is not None], 5))}')

# ================================================================ 4) combinados
print('\n4) COMBINADOS viento + frío (+ lluvia/nieve)')
T = lambda r: E(r, 'tc') if E(r, 'tc') is not None else ((r['tf'] - 32) / 1.8 if r['tf'] is not None else None)
PR = lambda r: E(r, 'll') is not None and (E(r, 'll') >= 1 or E(r, 'ni') > 0)
incremento('combinados (sin repetir los filtros de viento plus)', [
    ('viento ≥15 y T ≤0 °C', lambda r: None if T(r) is None else (r['w'] >= 15 and T(r) <= 0)),
    ('viento ≥15 y T ≤5 °C', lambda r: None if T(r) is None else (r['w'] >= 15 and T(r) <= 5)),
    ('T ≤0 °C y lluvia/nieve', lambda r: None if T(r) is None or r['e'] is None else (T(r) <= 0 and PR(r))),
    ('viento ≥15 y lluvia/nieve', lambda r: None if r['e'] is None else (r['w'] >= 15 and PR(r)))])
evaluar('[volumen] combinados fuera de la regla (viento 7-9,9)', [
    ('viento 7-9,9 y T ≤0 °C', lambda r: r['w'] is not None and 7 <= r['w'] < 10 and T(r) is not None and T(r) <= 0),
    ('viento 7-9,9 y T ≤0 y lluvia/nieve', lambda r: r['w'] is not None and 7 <= r['w'] < 10 and T(r) is not None and T(r) <= 0 and r['e'] is not None and PR(r))])

# ================================================================ 5) calma en estadios ventosos → Más
print('\n5) LADO CONTRARIO: calma y buen tiempo en estadios ventosos → Más')
VENT = {'CHI98', 'BUF00', 'CLE00', 'BOS00', 'NYC00', 'NYC01'}
for s in sorted(VENT):
    y = [r['w'] for r in G if r['stadium_id'] == s and r['w'] is not None]
    print(f'   {s}: viento medio {st.mean(y):.1f} mph, ≥10 en {sum(1 for v in y if v >= 10) / len(y):.0%} (n {len(y)})')
x = [r['L'] for r in G if r['stadium_id'] in VENT and r['w'] is not None and r['w'] < 5]; y = [r['L'] for r in G if r['stadium_id'] not in VENT and r['w'] is not None and r['w'] < 5]
print(f'   línea media en calma <5: ventosos {st.mean(x):.1f} (n {len(x)}) vs resto {st.mean(y):.1f} (n {len(y)})')
SECO = lambda r: r['e'] is not None and E(r, 'll') < 0.5 and E(r, 'ni') == 0
evaluar('[volumen, MÁS] calma en estadios ventosos', [
    ('viento <5', lambda r: r['stadium_id'] in VENT and r['w'] is not None and r['w'] < 5),
    ('viento <5 y seco', lambda r: r['stadium_id'] in VENT and r['w'] is not None and r['w'] < 5 and SECO(r)),
    ('viento <4 y seco', lambda r: r['stadium_id'] in VENT and r['w'] is not None and r['w'] < 4 and SECO(r)),
    ('viento <6, seco y T ≥5 °C', lambda r: r['stadium_id'] in VENT and r['w'] is not None and r['w'] < 6 and SECO(r) and T(r) is not None and T(r) >= 5)], lado=O)

# ================================================================ 6) previsión vs viento medido/real
print('\n6) SEÑAL: previsión que se tenía vs viento medido/real (mismos partidos con las cuatro, 2022-26, cierre)')
for etS, S in (('2022-26 con medido/ERA5/previsión', [r for r in G if r['p'] and r['e']]), ('2024-26 con previous-runs', [r for r in G if r['p'] and r['e'] and r['d1'] is not None])):
  print('   ' + etS + f' (n {len(S)})')
  for et, w in (('medido (nflverse, si hay)', lambda r: r['wm']), ('ERA5 (real a posteriori)', lambda r: E(r, 'v0')),
              ('previsión archivada a la hora del saque', lambda r: r['p']['v0']), ('previsión del día antes (−1 d)', lambda r: r['d1']),
              ('previsión de −2 d', lambda r: r['d2'])):
    for u in (10, 12):
        y = [x for x in (U(r) for r in S if w(r) is not None and w(r) >= u) if x is not None]
        y95 = [x for x in (U(r, 1.95) for r in S if w(r) is not None and w(r) >= u) if x is not None]
        if len(y) >= 5: print(f'     {et:42s} ≥{u}: {txt(zr(y, 5))} (1,95: {zr(y95, 5)[1]:+.1f}%)')
VAR[0] += 10

print(f'\nRESUMEN: {FAM[0]} familias, {VAR[0]} variantes · pasan ENTRENO+ELEGIR {len(PASAN)} (azar ~{FAM[0] * 0.16 * 0.16 * 1.5:.1f}) · '
      f'aprueban {len(APRUEBAN)} (azar ~{FAM[0] * 0.16 * 0.16 * 1.5 * 0.05:.2f}): {APRUEBAN or "ninguna"} · años en el ciego {anios}')

# ================================================================ robustez de la única aprobada (pase relativo ≥0 dentro de la regla)
PREL = lambda r: None if None in P2(r, 'pase_r') else sum(P2(r, 'pase_r')) / 2 >= 0
print('\nROBUSTEZ «pase relativo medio ≥0» dentro de la regla ≥10:')
for ph in 'ELC':
    for et, c in (('sí', True), ('no', False)):
        S = [r for r in G if fase(r) == ph and BASE(r) and PREL(r) is c]
        print(f'   {ph} {et}: 1,87 {txt(zr([x for x in (U(r) for r in S) if x is not None], 5))} · 1,95 {zr([x for x in (U(r, 1.95) for r in S) if x is not None], 5)[1]:+.1f}% · real {zr([x for x in (U(r, "real") for r in S) if x is not None], 5)[1]:+.1f}% · puntos − línea {st.mean(r["T"] - r["L"] for r in S):+.2f}')
for y in sorted({r['season'] for r in G if fase(r) == 'C'}):
    a = [x for x in (U(r) for r in G if r['season'] == y and BASE(r) and PREL(r) is True) if x is not None]
    b = [x for x in (U(r) for r in G if r['season'] == y and BASE(r) and PREL(r) is False) if x is not None]
    print(f'   {y}: sí {txt(zr(a, 3))} · no {txt(zr(b, 3))}')
for et, w in (('con ERA5 ≥10 como señal', lambda r: E(r, 'v') is not None and E(r, 'v') >= 10), ('viento 7-9,9 (fuera de la regla)', lambda r: r['w'] is not None and 7 <= r['w'] < 10),
              ('sin viento (<5): contraste', lambda r: r['w'] is not None and r['w'] < 5)):
    print(f'   {et}: ' + ' · '.join(f'{ph} sí {txt(zr([x for x in (U(r) for r in G if fase(r) == ph and w(r) and PREL(r) is True) if x is not None], 5))} / no {zr([x for x in (U(r) for r in G if fase(r) == ph and w(r) and PREL(r) is False) if x is not None], 5)[1]:+.1f}%' for ph in 'ELC'))
x = [r for r in G if fase(r) == 'C' and BASE(r) and PREL(r) is not None]
print(f'   ciego: partidos de la regla con estilo calculable {len(x)} de {sum(1 for r in G if fase(r) == "C" and BASE(r))}; apuestas/temporada sí {sum(1 for r in x if PREL(r)) / anios:.0f}, no {sum(1 for r in x if not PREL(r)) / anios:.0f}')
