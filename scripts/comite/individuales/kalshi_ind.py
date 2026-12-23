"""Kalshi (ask real de la vela horaria): UFC duración y método 2026, boxeo ganador/método/distancia 2025-26 y dardos partido a partido 2025-26.
Compra del SÍ al ask; del NO a 1 − bid; + 0,07·p(1−p). Horquilla ≤0,08 (dardos ≤0,10) y precio 0,05-0,95. Hora de la foto: UFC y boxeo, 3 h antes del
primer cierre del cartel del día; dardos, última vela completa ≥20 min antes del inicio que lleva el ticker (hora de Nueva York).
Uso: python3 -I kalshi_ind.py <dir individuales-datos> <ufc.pkl> <prefijo salida>"""
import sys, os, json, gzip, re, pickle, collections, time, calendar
from datetime import datetime, date, timedelta
from zoneinfo import ZoneInfo
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import Estudio, cortes
from tabla_norm import norm
D, UP, OUT = sys.argv[1:4]
ts = lambda s: datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()
leer = lambda s: [json.loads(l) for l in gzip.open(f'{D}/k_{s}.jsonl.gz', 'rt')]
MES = {m: i + 1 for i, m in enumerate('JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split())}
def fticker(ev):
    m = re.match(r'[A-Z0-9]+-(\d\d)([A-Z]{3})(\d\d)(\d{4})?', ev); return (date(2000 + int(m[1]), MES[m[2]], int(m[3])), m[4]) if m and m[2] in MES else (None, None)
def foto(m, t, hor=0.08, edad=6):
    """(precio de compra del SÍ, del NO) en la última vela cerrada en o antes de t"""
    v = [c for c in m['c'] or [] if c[0] <= t and c[0] > t - edad * 3600]
    if not v: return None, None
    _, b, a = v[-1][:3]
    if a is None or b is None or a - b > hor or a <= b: return None, None
    return (a if .05 <= a <= .95 else None), (1 - b if .05 <= 1 - b <= .95 else None)
def apunta(ini, m):
    """primer cierre del cartel ese día; se ignoran los cierres de otro día (combates cancelados antes)"""
    f = fticker(m['event_ticker'])[0]; t = ts(m['close_time'])
    if f and -2 * 3600 <= t - calendar.timegm(f.timetuple()) <= 34 * 3600: ini[f] = min(ini.get(f, 9e18), t)
co = lambda p: p + 0.07 * p * (1 - p)
val = lambda m: float(m['settlement_value_dollars']) if m.get('settlement_value_dollars') not in (None, '') else {'yes': 1., 'no': 0.}.get(m['result'])
def lados(E, fam, et, L, s=('Sí', 'No')):   # L: [(fecha, grupo, si, no, valor)]
    E.anadir(fam, f'{et} → {s[0]}', [(f, g, co(a), v) for f, g, a, b, v in L if a and v is not None]); E.anadir(fam, f'{et} → {s[1]}', [(f, g, co(b), 1 - v) for f, g, a, b, v in L if b and v is not None])
# ================= UFC
F = pickle.load(open(UP, 'rb')); PF = collections.defaultdict(list)
for x in F: PF[x['f']].append(x)
def busca(ev):
    f, _ = fticker(ev); cod = ev.split('-')[1][7:]
    if not f: return None
    for d in (0, 1, -1):
        for x in PF.get(f + timedelta(days=d), []):
            a, b = [[re.sub('[^A-Z]', '', norm(n).upper().replace(' ', '')), norm(n).upper().split()[-1]] for n in x['n']]
            for p, q in ((a, b), (b, a)):
                if any(cod.startswith(z[:3]) for z in p) and any(cod.endswith(z[:3]) for z in q): return x
M = {s: leer('KXUFC' + s) for s in ('FIGHT', 'DISTANCE', 'MOF', 'ROUNDS', 'MOV')}
ini = {}
for s in M.values():
    for m in s:
        apunta(ini, m)
B = collections.defaultdict(list); sin = set(); cas = {}
for s, ms in M.items():
    for m in ms:
        e = m['event_ticker']; cod = e.split('-')[1]
        if cod not in cas: cas[cod] = busca(e)
        x = cas[cod]
        if not x: sin.add(cod); continue
        t0 = ini.get(fticker(e)[0])
        if not t0: continue
        si, no = foto(m, t0 - 3 * 3600)
        if si or no: B[s].append(dict(x=x, m=m, f=str(x['f']), g=x['id'], si=si, no=no, v=val(m)))
print('sin emparejar, ejemplos', sorted(sin)[::12]); print('UFC Kalshi: peleas', len(cas), 'sin emparejar', len(sin), {s: len(b) for s, b in B.items()})
mal = [(b['x']['n'], b['x']['fin'], b['v']) for b in B['DISTANCE'] if b['v'] in (0, 1) and (b['x']['fin'] == 'decision') != (b['v'] == 1)]; print('descuadres distancia', len(mal), 'de', len(B['DISTANCE']), mal[:3])
c = cortes(sorted({b['g']: b['f'] for s in ('DISTANCE', 'MOF', 'ROUNDS', 'MOV') for b in B[s]}.values())); print('cortes', c)
E = Estudio('UFC duración y método (Kalshi)', c, 30, 40)
ed = lambda x: None not in x['edad']; paro = lambda x: [(x['f'] - p[-1]['f']).days if p else None for p in x['prev']]
FI = [('D1 base', 'todos', lambda x: True), ('D2 Apex', 'Apex', lambda x: x['apex']), ('D2 Apex', 'jaula grande', lambda x: x['apex'] is False), ('D4 sustituto/peso', 'sustituto ≤30 d o peso fallado', lambda x: any(x['peso']) or any(s is not None and s <= 30 for s in x['sus'])),
      ('D5 división', 'pesado o semipesado', lambda x: x['div'] in ('heavyweight', 'lightheavyweight')), ('D5 división', 'mujeres', lambda x: x['div'].startswith('womens')), ('D6 guardia', 'zurdo-diestro', lambda x: set(x['guardia']) == {'Southpaw', 'Orthodox'}),
      ('D7 edad', 'los dos ≥34', lambda x: ed(x) and min(x['edad']) >= 34), ('D7 edad', 'diferencia ≥8', lambda x: ed(x) and abs(x['edad'][0] - x['edad'][1]) >= 8), ('D8 inactividad/debut', 'uno ≥365 d', lambda x: any(p and p >= 365 for p in paro(x))), ('D8 inactividad/debut', 'debutante', lambda x: any(not p for p in x['prev']))]
tip = lambda m: 'KO' if re.search(r'KO|TKO', m['yes_sub_title'] or '') else 'Sumisión' if re.search('ubmission', m['yes_sub_title'] or '') else 'Decisión' if re.search('ecision', m['yes_sub_title'] or '') else None
MK = [('distancia', B['DISTANCE'])] + [(f'{t} (pelea)', [b for b in B['MOF'] if tip(b['m']) == t]) for t in ('KO', 'Sumisión')] + [(f'{t} (luchador)', [b for b in B['MOV'] if tip(b['m']) == t]) for t in ('KO', 'Sumisión', 'Decisión')]
for nom, L in MK:
    for fam, et, fil in FI: lados(E, f'{fam} · {nom}', et, [(b['f'], b['g'], b['si'], b['no'], b['v']) for b in L if fil(b['x'])])
    for a, z in ((.05, .15), (.15, .3), (.3, .5), (.5, .7), (.7, .95)): lados(E, f'D1 tramo · {nom}', f'{a}-{z}', [(b['f'], b['g'], b['si'], b['no'], b['v']) for b in L if a <= (b['si'] or 1 - b['no']) < z])
for k in '2345': lados(E, 'D1 asaltos', f'acaba antes del asalto {k}', [(b['f'], b['g'], b['si'], b['no'], b['v']) for b in B['ROUNDS'] if b['m']['ticker'].endswith('-' + k)])
E.cerrar(False, OUT + '_kufc.json')
# mejores z con las dos primeras fases juntas (descriptivo, sin CIEGO)
for v in sorted([v for v in E.V if v['eval']], key=lambda v: -min(v['R'][0][2], v['R'][1][2]))[:6]: print('   cerca:', v['fam'], v['var'], [(r[0], round(100 * r[1], 1), round(r[2], 2)) for r in v['R'][:2]])
# ================= boxeo
X = leer('KXBOXING'); ini = {}
for m in X: apunta(ini, m)
P = collections.defaultdict(list)
for m in X: P[m['event_ticker']].append(m)
R = []
for e, ms in P.items():
    f = fticker(e)[0]; cod = e.split('-')[1][7:]
    if not f or f not in ini: continue
    ms = [m for m in ms if not re.search(r'draw|tie', (m['yes_sub_title'] or ''), re.I)]
    for m in ms:
        si, no = foto(m, ini[f] - 3 * 3600); ap = re.sub('[^A-Z]', '', norm(m['yes_sub_title']).upper().split()[-1]) if m['yes_sub_title'] else ''
        R.append(dict(f=str(f), g=e, si=si, no=no, v=val(m), primero=cod.startswith(ap[:3]) and not cod.endswith(ap[:3]), segundo=cod.endswith(ap[:3]) and not cod.startswith(ap[:3])))
R = [r for r in R if r['si'] or r['no']]; c = cortes([r['f'] for r in R]); print('\nboxeo lados con precio', len(R), 'combates', len({r['g'] for r in R}), 'cortes', c)
E = Estudio('Boxeo (Kalshi)', c, 30, 40); T4 = lambda L: [(r['f'], r['g'], r['si'], r['no'], r['v']) for r in L]
for a, z in ((.05, .15), (.15, .3), (.3, .5), (.5, .7), (.7, .85), (.85, .96)): lados(E, 'B1 ganador por precio', f'{a}-{z}', T4([r for r in R if a <= (r['si'] or 1 - r['no']) < z]))
lados(E, 'B2 lado del promotor', 'primer nombre', T4([r for r in R if r['primero']])); lados(E, 'B2 lado del promotor', 'segundo nombre', T4([r for r in R if r['segundo']])); lados(E, 'B2 lado del promotor', 'primero y no favorito', T4([r for r in R if r['primero'] and (r['si'] or 1 - r['no']) < .5])); lados(E, 'B2 lado del promotor', 'segundo y no favorito', T4([r for r in R if r['segundo'] and (r['si'] or 1 - r['no']) < .5]))
for s, nom in (('KXBOXINGMOV', 'método'), ('KXBOXINGDISTANCE', 'distancia')):
    L = []
    for m in leer(s):
        f = fticker(m['event_ticker'])[0]
        if f not in ini: continue
        si, no = foto(m, ini[f] - 3 * 3600); L.append(dict(f=str(f), g=m['event_ticker'], si=si, no=no, v=val(m), t=tip(m) or ('empate' if re.search('draw', m['yes_sub_title'] or '', re.I) else 'otro')))
    for t in sorted({l['t'] for l in L}): lados(E, 'B3 ' + nom, t if s == 'KXBOXINGMOV' else 'llega a la distancia', T4([l for l in L if l['t'] == t]))
E.cerrar(True, OUT + '_kbox.json')
# ================= dardos
X = leer('KXDARTSMATCH'); P = collections.defaultdict(list); NY = ZoneInfo('America/New_York')
for m in X: P[m['event_ticker']].append(m)
J = collections.defaultdict(list); R = []; Q = []
for e, ms in P.items():
    f, h = fticker(e)
    if not f or not h or len(ms) != 2: continue
    try: t0 = datetime(f.year, f.month, f.day, int(h[:2]), int(h[2:]), tzinfo=NY).timestamp()
    except ValueError: continue
    mm = re.search(r'win the (.+?) vs (.+?) (?:darts|match)', ms[0]['title']); fin = max(ts(m['close_time']) for m in ms)
    if fin < t0: continue
    Q.append((t0, fin, e, ms, mm))
Q.sort(key=lambda q: q[0])
for t0, fin, e, ms, mm in Q:
    dia = datetime.fromtimestamp(t0, NY).date()
    ns = [norm(m['yes_sub_title']) for m in ms]; pv = [[z for z in J[n] if z[1] <= t0] for n in ns]; hoy = [[z for z in p if t0 - z[0] < 14 * 3600] for p in pv]
    for k in (0, 1):
        si, no = foto(ms[k], t0 - 1200, .10, 12); p = [sum(z[2] for z in q[-20:]) for q in pv]
        R.append(dict(f=str(dia), g=e, si=si, no=no, v=val(ms[k]), hoy=len(hoy[k]), hr=len(hoy[1 - k]), desc=(t0 - hoy[k][-1][1]) / 3600 if hoy[k] else None, dr=(t0 - hoy[1 - k][-1][1]) / 3600 if hoy[1 - k] else None, primero=bool(mm) and norm(mm[1]) == ns[k], n=len(pv[k]), nr=len(pv[1 - k]),
                      dur=(fin - t0) / 3600, tv=0, fs=len([z for z in Q if False])))
    for k in (0, 1): J[ns[k]].append((t0, fin, val(ms[k]) or 0))
porD = collections.Counter(r['f'] for r in R)
for r in R: r['suelo'] = porD[r['f']] / 2 >= 30   # jornada de muchos partidos (Players Championship, corto, al mejor de 11) frente a sesión de TV (≤16, formato largo)
R = [r for r in R if (r['si'] or r['no']) and r['v'] is not None]; c = cortes([r['f'] for r in R]); print('\ndardos: partidos', len(Q), 'lados con precio', len(R), 'partidos con precio', len({r['g'] for r in R}), 'cortes', c)
E = Estudio('Dardos (Kalshi)', c, 30, 40); px = lambda r: r['si'] or 1 - r['no']
def dd(fam, et, fil): E.anadir(fam, et + ' → a favor', [(r['f'], r['g'], co(r['si']), r['v']) for r in R if r['si'] and fil(r)]); E.anadir(fam, et + ' → en contra', [(r['f'], r['g'], co(r['no']), 1 - r['v']) for r in R if r['no'] and fil(r)])
for a, z in ((.05, .25), (.25, .4), (.4, .5), (.5, .6), (.6, .75), (.75, .96)):
    dd('S0 precio', f'{a}-{z}', lambda r: a <= px(r) < z)
for n, s in (('formato corto (jornada ≥30 partidos)', True), ('formato largo (sesión TV)', False)): dd('S1 formato', n + ', favorito', lambda r: r['suelo'] == s and px(r) >= .5); dd('S1 formato', n + ', no favorito', lambda r: r['suelo'] == s and px(r) < .5)
dd('S2 mismo día', 'ya jugó hoy y el rival no', lambda r: r['hoy'] > 0 and r['hr'] == 0); dd('S2 mismo día', '≥2 partidos más que el rival', lambda r: r['hoy'] - r['hr'] >= 2); dd('S2 mismo día', '≥1 h menos de descanso', lambda r: r['desc'] is not None and r['dr'] is not None and r['dr'] - r['desc'] >= 1); dd('S2 mismo día', 'descanso <45 min (rival más)', lambda r: r['desc'] is not None and r['desc'] < .75 and (r['dr'] or 9) > .75)
dd('S3 orden del cartel', 'figura primero', lambda r: r['primero']); dd('S3 orden del cartel', 'primero y no favorito', lambda r: r['primero'] and px(r) < .5); dd('S3 orden del cartel', 'primero, sesión TV', lambda r: r['primero'] and not r['suelo'])
dd('S4 inexperto contra habitual', '≤3 partidos previos, rival ≥15', lambda r: r['n'] <= 3 and r['nr'] >= 15); dd('S4 inexperto contra habitual', 'habitual favorito', lambda r: r['n'] >= 15 and r['nr'] <= 3 and px(r) >= .5)
E.cerrar(True, OUT + '_kdar.json')
