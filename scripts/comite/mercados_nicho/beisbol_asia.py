"""KBO y NPB: efecto físico del tiempo (viento, dirección, calor, lluvia, humedad; cúpula como placebo) sobre las carreras, y
familias de cansancio/tiempo contra el precio REAL de Polymarket (ganador; no hay totales gratis).
Datos: calendario-resultado oficial (koreabaseball.com, npb.jp), Open-Meteo horario en el estadio (3 h desde el inicio).
Uso: python3 -I beisbol_asia.py <datos_dir> > salida_beisbol_asia.txt
"""
import sys, os, re, json, gzip, math, collections, html as H
from datetime import datetime, timedelta, timezone
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import km, cortes, evaluar, informe, resumen
from poly_precios import cargar

DIR = sys.argv[1]
AQUI = os.path.dirname(os.path.abspath(__file__))
from calendario_asia import EST, JST, kbo_partidos, npb_partidos

# ---------------------------------------------------------------- partidos
P = []
for l in gzip.open(os.path.join(DIR, 'kbo_crudo.jsonl.gz'), 'rt'):
    d = json.loads(l); P += kbo_partidos(d['y'], d['js'])
for l in gzip.open(os.path.join(DIR, 'npb_crudo.jsonl.gz'), 'rt'):
    d = json.loads(l); P += npb_partidos(d['y'], d['html'])
P.sort(key=lambda p: p['t'])
jug = [p for p in P if p['cl'] is not None]
print(f'Partidos: KBO {sum(p["liga"] == "kbo" for p in P)} ({sum(p["liga"] == "kbo" for p in jug)} jugados) · NPB {sum(p["liga"] == "npb" for p in P)} '
      f'({sum(p["liga"] == "npb" for p in jug)} jugados) · {P[0]["t"].date()} → {P[-1]["t"].date()}')
print('sin estadio conocido (top):', collections.Counter((p['liga'], p['sede']) for p in jug if not p['est']).most_common(12))
print('suspensiones KBO por motivo:', collections.Counter(p['nota'] for p in P if p['liga'] == 'kbo' and p['nota'] not in ('-', '')).most_common())

# ---------------------------------------------------------------- tiempo
MET = {}
for k in EST:
    try:
        m = json.load(gzip.open(os.path.join(DIR, f'meteo_{k}.json.gz'), 'rt'))
    except Exception:
        m = {}
    if m.get('time'):
        MET[k] = ({t: i for i, t in enumerate(m['time'])}, m)
print('estadios con tiempo:', len(MET), 'de', len(EST))


def tiempo(p):
    if p['est'] not in MET: return None
    idx, m = MET[p['est']]
    u = p['t'].astimezone(timezone.utc).replace(minute=0)
    ii = [idx.get((u + timedelta(hours=h)).strftime('%Y-%m-%dT%H:%M')) for h in range(3)]
    if any(i is None for i in ii): return None
    g = lambda v: [m[v][i] for i in ii if m[v][i] is not None]
    ws, wd = g('wind_speed_10m'), g('wind_direction_10m')
    if not ws: return None
    u_ = np.mean([s * math.sin(math.radians(a)) for s, a in zip(ws, wd)]); v_ = np.mean([s * math.cos(math.radians(a)) for s, a in zip(ws, wd)])
    return dict(temp=np.mean(g('temperature_2m')), hum=np.mean(g('relative_humidity_2m')), lluvia=sum(g('precipitation')), viento=np.mean(ws),
                racha=max(g('wind_gusts_10m') or [0]), dir=(math.degrees(math.atan2(u_, v_)) + 360) % 360)


for p in jug:
    p['w'] = tiempo(p)
    p['techo'] = EST[p['est']]['techo'] if p['est'] else None
    p['tot'] = p['cl'] + p['cv']
con = [p for p in jug if p['w']]
print('jugados con tiempo:', len(con))

# ---------------------------------------------------------------- efecto físico sobre las carreras
# residuo = carreras − media de (liga, temporada) − factor del estadio (medido en ENTRENO)
c1, c2 = cortes([p['t'] for p in con])
print('cortes efecto físico: ENTRENO <', c1.date(), '≤ ELEGIR <', c2.date(), '≤ CIEGO')
med = collections.defaultdict(list)
for p in con: med[(p['liga'], p['t'].year)].append(p['tot'])
med = {k: np.mean(v) for k, v in med.items()}
fe = collections.defaultdict(list)
for p in con:
    if p['t'] < c1: fe[p['est']].append(p['tot'] - med[(p['liga'], p['t'].year)])
fe = {k: np.mean(v) for k, v in fe.items()}
for p in con: p['res'] = p['tot'] - med[(p['liga'], p['t'].year)] - fe.get(p['est'], 0.0)

FASES = [('ENTRENO', lambda p: p['t'] < c1), ('ELEGIR', lambda p: c1 <= p['t'] < c2), ('CIEGO', lambda p: p['t'] >= c2)]


def tabla(titulo, grupos):
    print(f'\n{titulo}')
    for nom, cond in grupos:
        lin = f'  {nom:44s}'
        for fn, ff in FASES + [('TODO', lambda p: True)]:
            xs = [p['res'] for p in con if ff(p) and cond(p)]
            lin += f' | {fn} n {len(xs):5d} {np.mean(xs) if xs else float("nan"):+.2f}±{(np.std(xs) / math.sqrt(len(xs))) if len(xs) > 1 else float("nan"):.2f}'
        print(lin)


abierto = lambda p: p['techo'] == 'abierto'
cupula = lambda p: p['techo'] in ('cupula', 'retractil', 'semicupula')
for liga in ('kbo', 'npb'):
    L = lambda p, liga=liga: p['liga'] == liga
    tabla(f'{liga.upper()} carreras por encima de lo normal (residuo) según el tiempo', [
        ('abierto, viento <2 m/s', lambda p: L(p) and abierto(p) and p['w']['viento'] < 2),
        ('abierto, viento 2-4 m/s', lambda p: L(p) and abierto(p) and 2 <= p['w']['viento'] < 4),
        ('abierto, viento 4-6 m/s', lambda p: L(p) and abierto(p) and 4 <= p['w']['viento'] < 6),
        ('abierto, viento ≥6 m/s', lambda p: L(p) and abierto(p) and p['w']['viento'] >= 6),
        ('CÚPULA (placebo), viento ≥5 m/s', lambda p: L(p) and cupula(p) and p['w']['viento'] >= 5),
        ('abierto, calor ≥30 °C', lambda p: L(p) and abierto(p) and p['w']['temp'] >= 30),
        ('abierto, frío <12 °C', lambda p: L(p) and abierto(p) and p['w']['temp'] < 12),
        ('CÚPULA (placebo), calor ≥30 °C', lambda p: L(p) and cupula(p) and p['w']['temp'] >= 30),
        ('abierto, lluvia ≥1 mm en 3 h', lambda p: L(p) and abierto(p) and p['w']['lluvia'] >= 1),
        ('abierto, lluvia ≥5 mm en 3 h', lambda p: L(p) and abierto(p) and p['w']['lluvia'] >= 5),
        ('abierto, humedad ≥85 %', lambda p: L(p) and abierto(p) and p['w']['hum'] >= 85),
    ])

# dirección del viento aprendida en ENTRENO por estadio abierto (sectores de 45°): ¿se repite fuera de muestra?
print('\nDirección del viento por estadio abierto (viento ≥4 m/s): sectores «a favor» aprendidos en ENTRENO (residuo medio > 0,5 con n ≥ 8)')
sec = lambda p: int(((p['w']['dir'] + 22.5) % 360) // 45)
favor, contra = set(), set()
for k in sorted(EST):
    if EST[k]['techo'] != 'abierto': continue
    xs = collections.defaultdict(list)
    for p in con:
        if p['est'] == k and p['t'] < c1 and p['w']['viento'] >= 4: xs[sec(p)].append(p['res'])
    for s, v in xs.items():
        if len(v) >= 8 and np.mean(v) > 0.5: favor.add((k, s))
        if len(v) >= 8 and np.mean(v) < -0.5: contra.add((k, s))
print('  sectores a favor:', sorted(favor)); print('  sectores en contra:', sorted(contra))
tabla('Viento ≥4 m/s en sector aprendido (prueba fuera de muestra = ELEGIR y CIEGO)', [
    ('sector «a favor» (más carreras)', lambda p: (p['est'], sec(p)) in favor and p['w']['viento'] >= 4),
    ('sector «en contra» (menos carreras)', lambda p: (p['est'], sec(p)) in contra and p['w']['viento'] >= 4),
    ('Koshien/Jingu/Sajik/Chiba viento ≥6 m/s', lambda p: p['est'] in ('npb_koshien', 'npb_jingu', 'kbo_sajik', 'npb_chiba') and p['w']['viento'] >= 6),
    ('ZOZO Marine (Chiba) viento ≥8 m/s', lambda p: p['est'] == 'npb_chiba' and p['w']['viento'] >= 8),
])
# regresión lineal simple (todo el periodo, abiertos vs cúpula)
for nom, cond in (('abiertos', abierto), ('cúpulas', cupula)):
    xs = [p for p in con if cond(p)]
    X = np.array([[1, p['w']['viento'], p['w']['temp'], min(p['w']['lluvia'], 10), p['w']['hum']] for p in xs]); y = np.array([p['res'] for p in xs])
    b, *_ = np.linalg.lstsq(X, y, rcond=None)
    e = y - X @ b; se = np.sqrt(np.diag(np.linalg.inv(X.T @ X)) * e.var())
    print(f'Regresión residuo de carreras ({nom}, n {len(xs)}): ' + ', '.join(f'{n} {bb:+.3f} (z {bb / s:+.1f})' for n, bb, s in zip(['const', 'viento m/s', 'temp °C', 'lluvia mm', 'humedad %'], b, se)))

# control de estación: residuo frente a la media de (liga, año, MES) — el calor no debe ser solo «agosto»
mm = collections.defaultdict(list)
for p in con: mm[(p['liga'], p['t'].year, p['t'].month)].append(p['res'])
mm = {k: np.mean(v) for k, v in mm.items()}
for nom, cond in (('abiertos', abierto), ('cúpulas', cupula)):
    xs = [p for p in con if cond(p)]
    X = np.array([[1, p['w']['viento'], p['w']['temp'], min(p['w']['lluvia'], 10), p['w']['hum']] for p in xs])
    y = np.array([p['res'] - mm[(p['liga'], p['t'].year, p['t'].month)] for p in xs])
    b, *_ = np.linalg.lstsq(X, y, rcond=None)
    e = y - X @ b; se = np.sqrt(np.diag(np.linalg.inv(X.T @ X)) * e.var())
    print(f'Con control de mes ({nom}, n {len(xs)}): ' + ', '.join(f'{n} {bb:+.3f} (z {bb / s:+.1f})' for n, bb, s in zip(['const', 'viento m/s', 'temp °C', 'lluvia mm', 'humedad %'], b, se)))

# ---------------------------------------------------------------- Polymarket: ganador con precio real
print('\n================ Polymarket (ganador, compra real de tomador 6 h-1 min antes; comisión incluida)')
M = cargar(DIR)
KO = {'kbo': {'KT': ['kt wiz'], '한화': ['hanwha'], '롯데': ['lotte'], '두산': ['doosan'], 'KIA': ['kia'], '삼성': ['samsung'], 'LG': ['lg twins'], 'SSG': ['ssg'],
              'NC': ['nc dinos'], '키움': ['kiwoom']},
      'npb': {'巨人': ['giants'], '阪神': ['tigers'], 'DeNA': ['baystars'], '広島': ['carp'], 'ヤクルト': ['swallows'], '中日': ['dragons'],
              'ソフトバンク': ['hawks'], '日本ハム': ['fighters'], 'オリックス': ['buffaloes'], '楽天': ['eagles'], '西武': ['lions'], 'ロッテ': ['marines']}}
idx = collections.defaultdict(list)
for p in P: idx[(p['liga'], p['t'].date())].append(p)
ult_lugar = {}
for p in P:     # cansancio: km desde el partido anterior del equipo y días de descanso
    if p['cl'] is None: continue
    for lado in ('loc', 'vis'):
        e = (p['liga'], p[lado]); prev = ult_lugar.get(e)
        if prev and p['est'] and prev[1] and (p['t'] - prev[0]).days < 10:
            a, b = EST[prev[1]], EST[p['est']]
            p[lado + '_km'] = km((a['lat'], a['lon']), (b['lat'], b['lon'])); p[lado + '_desc'] = (p['t'].date() - prev[0].date()).days - 1
            p[lado + '_ayer_noche'] = prev[0].hour >= 17 and p['t'].hour < 17 and p[lado + '_desc'] == 0
        ult_lugar[e] = (p['t'], p['est'])

apu = []        # (fam, var, t, gana, cuota)
emp = 0
for mid, mk in M.items():
    if mk['fam'] not in ('kbo', 'npb') or mk['mt'] != 'moneyline' or not mk['gi']: continue
    d = datetime.fromtimestamp(mk['gi'], JST).date()
    cand = idx.get((mk['fam'], d), [])
    lados = [str(x).lower() for x in mk['lados']]
    p = None
    for c in cand:
        nl = KO[mk['fam']].get(c['loc'], ['?']); nv = KO[mk['fam']].get(c['vis'], ['?'])
        if (any(n in lados[0] for n in nl) or any(n in lados[1] for n in nl)) and (any(n in lados[0] for n in nv) or any(n in lados[1] for n in nv)):
            p = c; break
    if not p or p['cl'] is None or p['cl'] == p['cv']: continue
    emp += 1
    iloc = 0 if any(n in lados[0] for n in KO[mk['fam']].get(p['loc'], ['?'])) else 1
    for o in (0, 1):
        if mk['cuota'][o] is None or mk['res'][o] not in (0.0, 1.0): continue
        es_loc = o == iloc
        pr = mk['p'][o]
        rasgos = dict(local=es_loc, fav=pr >= 0.5, p=pr, w=p.get('w'), techo=p.get('techo'), rival_km=p.get(('vis' if es_loc else 'loc') + '_km'),
                      rival_desc=p.get(('vis' if es_loc else 'loc') + '_desc'), rival_noche=p.get(('vis' if es_loc else 'loc') + '_ayer_noche'),
                      yo_km=p.get(('loc' if es_loc else 'vis') + '_km'), yo_desc=p.get(('loc' if es_loc else 'vis') + '_desc'))
        apu.append(dict(liga=mk['fam'], t=datetime.fromtimestamp(mk['gi'], timezone.utc), gana=mk['res'][o], cuota=mk['cuota'][o], **rasgos))
print(f'mercados de ganador emparejados con el resultado oficial: {emp} · apuestas posibles (lado con compra real): {len(apu)}')

FAMS = {
    'local': lambda a: a['local'], 'visitante': lambda a: not a['local'],
    'favorito': lambda a: a['fav'], 'no favorito': lambda a: not a['fav'],
    'no favorito 0,30-0,45': lambda a: 0.30 <= a['p'] < 0.45, 'favorito ≥0,60': lambda a: a['p'] >= 0.60,
    'rival viajó ≥250 km sin descanso': lambda a: (a['rival_km'] or 0) >= 250 and a['rival_desc'] == 0,
    'rival viajó ≥250 km sin descanso y yo no viajé': lambda a: (a['rival_km'] or 0) >= 250 and a['rival_desc'] == 0 and (a['yo_km'] or 0) < 50,
    'rival de día tras jugar de noche': lambda a: bool(a['rival_noche']),
    'no favorito con viento ≥5 m/s (abierto)': lambda a: not a['fav'] and a['techo'] == 'abierto' and a['w'] and a['w']['viento'] >= 5,
    'no favorito con calor ≥30 °C (abierto)': lambda a: not a['fav'] and a['techo'] == 'abierto' and a['w'] and a['w']['temp'] >= 30,
    'no favorito con lluvia ≥1 mm (abierto)': lambda a: not a['fav'] and a['techo'] == 'abierto' and a['w'] and a['w']['lluvia'] >= 1,
    'favorito con cúpula': lambda a: a['fav'] and a['techo'] in ('cupula', 'retractil', 'semicupula'),
}
for liga in ('kbo', 'npb', 'ambas'):
    A = [a for a in apu if liga == 'ambas' or a['liga'] == liga]
    if len(A) < 100: continue
    k1, k2 = cortes([a['t'] for a in A])
    print(f'\n{liga.upper()}: {len(A)} apuestas · cortes {k1.date()} / {k2.date()} · ROI de todo (comprar cualquier lado) {resumen([a["gana"] for a in A], [a["cuota"] for a in A])[1]:+.3f}')
    filas = []
    for nom, f in FAMS.items():
        S = [a for a in A if f(a)]
        if S: filas.append(dict(familia=nom, variante=liga, **evaluar([a['t'] for a in S], [a['gana'] for a in S], [a['cuota'] for a in S], k1, k2, n_min=60)))
    informe(filas, f'{liga.upper()} ganador en Polymarket')
