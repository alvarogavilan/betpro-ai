"""Golf · histórico de rondas con hora de salida (ESPN API pública).
Por cada torneo (PGA Tour y DP World Tour, 2015→hoy): jugadores, golpes por ronda, hora de salida (UTC), tee de salida,
campo y grupo (endpoint playersummary). Guarda datos/hist/<tour>/<evento>.json.gz; reanudable (salta lo ya guardado).
extra: lista de giras y años, p.ej. "pga,eur:2015-2026".
"""
import os, sys, json, gzip, time, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor

CAB = {'User-Agent': 'research-client/1.0', 'Accept': 'application/json'}
T0 = float(os.environ.get("GOLF_T0") or time.time()); LIMITE = 320 * 60


def http(url, n=4):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=40) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and i < n - 1:
                time.sleep(4 * (i + 1)); continue
            return None
        except Exception:
            if i < n - 1:
                time.sleep(3 * (i + 1)); continue
            return None


NOMBRES = {}


def jugador(tour, ev, pid):
    d = http(f'https://site.web.api.espn.com/apis/site/v2/sports/golf/{tour}/leaderboard/{ev}/playersummary?player={pid}')
    if not d:
        return None
    NOMBRES[pid] = (d.get('profile') or {}).get('displayName')
    rs = []
    for r in d.get('rounds') or []:
        hoyos = len(r.get('linescores') or [])
        rs.append([r.get('period'), r.get('value'), r.get('teeTime'), r.get('startTee'), r.get('courseId'),
                   r.get('groupNumber'), hoyos])
    return rs


def evento(tour, e, dest):
    ev = e['id']
    core = http(f'https://sports.core.api.espn.com/v2/sports/golf/leagues/{tour}/events/{ev}') or {}
    cursos = [{'id': c.get('id'), 'nombre': c.get('name'), 'dir': c.get('address'), 'par': c.get('shotsToPar'),
               'yardas': c.get('totalYards')} for c in core.get('courses') or []]
    comp = (e.get('competitions') or [{}])[0].get('competitors') or []
    ids = [(c['id'], (c.get('athlete') or {}).get('displayName'), c.get('order'), c.get('score')) for c in comp]
    if not comp and e.get('_core'):
        d = http(f'https://sports.core.api.espn.com/v2/sports/golf/leagues/{tour}/events/{ev}/competitions/{ev}/competitors?limit=300') or {}
        for i, it in enumerate(d.get('items') or []):
            ref = it.get('$ref') or ''
            pid = ref.split('/competitors/')[-1].split('?')[0] if '/competitors/' in ref else None
            if pid:
                ids.append((pid, None, i + 1, None))
    with ThreadPoolExecutor(8) as ex:
        rs = list(ex.map(lambda x: jugador(tour, ev, x[0]), ids))
    jug = [[i[0], i[1] or NOMBRES.get(i[0]), i[2], i[3], r] for i, r in zip(ids, rs)]
    if not jug:
        return 0, 0
    falt = sum(r is None for r in rs)
    out = {'id': ev, 'tour': tour, 'nombre': e.get('name'), 'inicio': e.get('date'), 'fin': e.get('endDate'),
           'cursos': cursos, 'jug': jug, 'faltan': falt}
    with gzip.open(dest, 'wt') as f:
        json.dump(out, f)
    return len(jug), falt


def main(DIR, extra):
    giras, _, anos = (extra or 'pga,eur:2015-2026').partition(':')
    a0, _, a1 = anos.partition('-')
    hechos = 0
    for anio in range(int(a1 or 2026), int(a0) - 1, -1):
        for tour in giras.split(','):
            sb = http(f'https://site.api.espn.com/apis/site/v2/sports/golf/{tour}/scoreboard?dates={anio}')
            if not sb:
                print('sin scoreboard', tour, anio); continue
            d = os.path.join(DIR, 'hist', tour); os.makedirs(d, exist_ok=True)
            evs = sb.get('events') or []
            ids = {e['id'] for e in evs}
            # años antiguos: el scoreboard no trae todos los torneos; se completan con el calendario + API core
            for c in ((sb.get('leagues') or [{}])[0].get('calendar') or []):
                cid = str(c.get('id') or '')
                fin = c.get('endDate') or ''
                if cid and cid not in ids and fin[:4] == str(anio) and fin < time.strftime('%Y-%m-%dT%H:%MZ', time.gmtime(time.time() - 3 * 86400)):
                    evs.append({'id': cid, 'name': c.get('label'), 'date': c.get('startDate'), 'endDate': fin,
                                'status': {'type': {'state': 'post'}}, '_core': True})
            print(tour, anio, len(evs), 'torneos', flush=True)
            for e in evs:
                if time.time() - T0 > LIMITE:
                    print('tiempo agotado; se reanuda en la siguiente'); return
                st = ((e.get('status') or {}).get('type') or {}).get('state')
                dest = os.path.join(d, f"{e['id']}.json.gz")
                if st != 'post' or os.path.exists(dest):
                    continue
                n, f = evento(tour, e, dest); hechos += 1
                print(' ', e['id'], e.get('date', '')[:10], e.get('name'), n, 'jug', f, 'fallos', flush=True)
    print('torneos nuevos', hechos)
