"""Papel: línea en directo al descanso del universitario frente al modelo de ritmo (PROTOCOLO.md). Lo llama papel_ncaab_arbitros.py; no avisa a nadie."""
import json, os, time
M = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'modelo.json'))); K = M['K']


def _n(b, *ks):
    for k in ks:
        try:
            return float(b[k])
        except Exception:
            pass
    return None


def _par(b, k):
    try:
        a, c = str(b[k]).split('-'); return float(a), float(c)
    except Exception:
        return None, None


def rasgos(box, ph, pa, total, sp, l2):
    """variables del modelo con la estadística acumulada de los dos equipos; None si falta algo"""
    T = dict.fromkeys(('fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'ore', 'tov', 'pf'), 0.0)
    for q in ('home', 'away'):
        b = box.get(q) or {}
        v = [*_par(b, 'fieldGoalsMade-fieldGoalsAttempted'), *_par(b, 'threePointFieldGoalsMade-threePointFieldGoalsAttempted'), *_par(b, 'freeThrowsMade-freeThrowsAttempted'),
             _n(b, 'offensiveRebounds'), _n(b, 'totalTurnovers', 'turnovers'), _n(b, 'fouls')]
        if any(x is None for x in v):
            return None
        for k, x in zip(T, v):
            T[k] += x
    if T['fga'] < 30 or None in (ph, pa, total, l2):
        return None
    pos = T['fga'] - T['ore'] + T['tov'] + .44 * T['fta']
    return dict(rit=pos - (K['a'] + K['b'] * total), Ts3=3 * (T['tpm'] - K['p3'] * T['tpa']), Ts2=2 * ((T['fgm'] - T['tpm']) - K['p2'] * (T['fga'] - T['tpa'])), TsL=T['ftm'] - K['pL'] * T['fta'],
                Ttpa=T['tpa'], Tore=T['ore'], Tpf=T['pf'], Tfta=T['fta'], p1=ph + pa, l2=l2, to=total, amar=abs(ph - pa), asp=abs(sp or 0))


def prevision(r):
    p = M['m'] + sum(b * (r[f] - m) / s for f, m, s, b in zip(M['F'], M['mu'], M['sd'], M['b']))
    return round(p, 2), ('menos' if p <= M['lo'] else 'mas' if p >= M['hi'] else None)


ALTO, CORTE = 1.789619244971559, 1.537523968442799   # A2 (basket_vivo, 26/12): trío en el 10 % que más pita y modelo en el 20 % alto


def justa(k):
    """total que Kalshi ve al 50 %: [linea, sí_ask, no_ask] → línea"""
    x = sorted((L, (y + 1 - n) / 2) for L, y, n in k if L and y and n and 0 < y < 1 and 0 < n < 1 and y + n < 1.13)
    for (a, p), (b, q) in zip(x, x[1:]):
        if p >= .5 > q:
            return a + (p - .5) / (p - q) * (b - a)
    return None


def sana(k):
    """escalera de Kalshi coherente: al menos 3 líneas con compra y venta juntas y probabilidad siempre a la baja"""
    x = sorted((L, (y + 1 - n) / 2) for L, y, n in k if L and y and n and 0 < y < 1 and 0 < n < 1 and .97 < y + n < 1.13)
    return len(x) >= 3 and all(b[1] < a[1] for a, b in zip(x, x[1:]))


def linea_actual(vivo, kalshi, foto):
    """(línea del partido, fuente, fiable). Al empezar el descanso ESPN enseña a menudo la línea de antes: en 39 de 60 casos con
    3 puntos o más de diferencia acabó más cerca Kalshi (1/01/2027) y 3 de los 4 primeros avisos no cumplían con la línea buena.
    Manda Kalshi si se aparta 2 puntos o más; con ESPN sola solo vale la segunda foto, unos 6 minutos después."""
    e = (vivo or {}).get('total'); k = justa(kalshi) if sana(kalshi or []) else None
    if k:
        return (e, 'espn', True) if e and abs(e - k) < 2 else (k, 'kalshi', True)
    return (e, 'espn', foto >= 2) if e else (None, None, False)


def vuelta(eventos, resumen, lineas, mercados, anexar, leer, trio=None, avisar=None):
    """graba los partidos en el descanso; devuelve cuántos partidos conviene seguir de cerca"""
    ya = {}
    for x in leer('descanso.jsonl'):
        ya.setdefault(x['id'], []).append(x['t'])
    avisados = {x['id'] for x in leer('picks_descanso.jsonl')}
    cerca, n = 0, 0
    for e in {x['id']: x for x in eventos}.values():
        st = e.get('status') or {}; ty = st.get('type') or {}; per = st.get('period')
        if ty.get('state') != 'in':
            continue
        try:
            mm = int(str(st.get('displayClock')).split(':')[0]) if ':' in str(st.get('displayClock')) else 0
        except ValueError:
            mm = 20
        medio = ty.get('name') == 'STATUS_HALFTIME'
        if medio or (per == 1 and mm < 8):
            cerca += 1
        v = ya.get(e['id'], [])
        if not medio or len(v) >= 2 or (v and time.time() - v[-1] < 330):
            continue
        r = resumen(e['id'])
        if not r:
            continue
        L = lineas(e['id'], r['pc']); pre, vivo = L.get('pre') or {}, L.get('vivo') or {}
        ph, pa = [(r['eq'].get(q) or {}).get('pts') for q in ('home', 'away')]
        f = dict(id=e['id'], t=round(time.time()), foto=len(v) + 1, nombre=e.get('name'), neutral=r['neutral'], ph=ph, pa=pa, pre=pre, vivo=vivo, box=r['box'], refs=[o['n'] for o in r['ofic'] if o.get('n')])
        if len(v) < 2:
            try:
                f['kalshi'] = [[m.get('linea'), m.get('yes_ask'), m.get('no_ask')] for m in mercados(r) if m.get('f') == 'kalshi' and .25 < (m.get('no_ask') or 0) < .78]
            except Exception as ex:
                f['kalshi'] = []; f['error'] = str(ex)[:100]
        f['total'], f['fuente'], fiable = linea_actual(vivo, f.get('kalshi') or [], len(v) + 1)
        if f['total'] and None not in (ph, pa):
            x = rasgos(r['box'], ph, pa, pre.get('total'), pre.get('sp'), f['total'] - ph - pa)
            if x:
                f['p'], f['lado'] = prevision(x)
        f['trio'] = trio(r, pre) if trio else None
        f['cumple'] = (f['trio'] or -9) >= ALTO and f.get('p', -9) >= CORTE
        anexar('descanso.jsonl', [f]); n += 1
        if f['cumple'] and not fiable:
            print('descanso: cumple con ESPN sola, se espera a la segunda foto:', e.get('name'))
        if f['cumple'] and fiable and e['id'] not in avisados:
            avisados.add(e['id'])
            anexar('picks_descanso.jsonl', [dict(id=f['id'], t=f['t'], nombre=f['nombre'], inicio=r['fecha'], ph=int(ph), pa=int(pa), total=round(f['total'], 1), trio=round(f['trio'], 2), p=f['p'], pre=pre, vivo=vivo, kalshi=f.get('kalshi'), local=r['eq'].get('home'), visitante=r['eq'].get('away'))])
            if avisar:
                avisar()
    if n:
        print('descansos grabados', n)
    return cerca
