"""Papel, sin Telegram: cuotas de jugador de la NBA (las que publica ESPN en su API abierta) unos 12 minutos antes de cada partido, con la hora de la lectura,
y el parte de lesiones y los quintetos de ese momento. Sirve para examinar PP1 y PP2 (ola6/nba_props) con precio y hora seguros.
Uso: cuotas.py <carpeta> [minutos]   Cubre los partidos que empiezan en los próximos <minutos> (75). Un fichero por partido: <AAAA-MM>/<id>.json.gz"""
import sys, os, json, gzip, time, urllib.request, urllib.error
from datetime import datetime, timedelta, timezone
D = sys.argv[1]; VENT = float(sys.argv[2]) if len(sys.argv) > 2 else 75; ANTES = 12
C = 'https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba'; S = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba'
ahora = lambda: datetime.now(timezone.utc)


def get(u, n=4):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(u.replace('http://', 'https://'), headers={'User-Agent': 'research-client/1.0', 'Accept-Encoding': 'gzip'}), timeout=40) as r: b = r.read()
            return json.loads(gzip.decompress(b) if b[:2] == b'\x1f\x8b' else b)
        except urllib.error.HTTPError as e:
            if e.code in (400, 401, 403, 404): print('  ', e.code, u[:110]); return None   # si dice que no, no se insiste
        except Exception as e: print('  ', type(e).__name__, u[:110])
        time.sleep(2 * (i + 1))


idd = lambda o: ((o or {}).get('$ref') or '').split('?')[0].rsplit('/', 1)[-1]


def fila(i):
    """[tipo, jugador, lado o/u, cuota, línea, hora que pone la casa]"""
    x = i.get('odds') or {}; cu = i.get('current') or {}; op = i.get('open') or {}
    l = 'o' if 'over' in cu or 'over' in op else 'u' if 'under' in cu or 'under' in op else ''; k = {'o': 'over', 'u': 'under'}.get(l)
    v = (x.get('decimal') or {}).get('value'); v = v if v not in (None, '') else (cu.get(k) or {}).get('value') if k else None
    t = (x.get('total') or {}).get('value'); t = t if t not in (None, '') else (cu.get('target') or {}).get('value')
    return [(i.get('type') or {}).get('name'), idd(i.get('athlete')), l, v, t, i.get('lastUpdated')]


def foto(ev):
    e = ev['id']; c = ev['competitions'][0]
    r = dict(e=e, t=ev['date'], leido=ahora().isoformat(timespec='seconds'), n=ev.get('shortName'), eq=[[k['homeAway'], k['team']['id'], k['team'].get('abbreviation')] for k in c['competitors']], linea=[], props={})
    for o in (get(f'{C}/events/{e}/competitions/{e}/odds?limit=50') or {}).get('items') or []:
        p = o.get('provider') or {}
        if 'live' in (p.get('name') or '').lower(): continue
        r['linea'].append([p.get('id'), p.get('name'), o.get('spread'), o.get('overUnder'), o.get('overOdds'), o.get('underOdds')]); ref = (o.get('propBets') or {}).get('$ref')
        F, g = [], 1
        while ref:
            d = get(ref + ('&' if '?' in ref else '?') + f'limit=1000&page={g}') or {}; F += [f for f in map(fila, d.get('items') or []) if f[3] is not None or f[4] is not None]
            if g >= (d.get('pageCount') or 1): break
            g += 1
        if F: r['props'][str(p.get('id'))] = F
    s = get(f'{S}/summary?event={e}') or {}
    r['lesiones'] = [[(q.get('team') or {}).get('id'), (j.get('athlete') or {}).get('id'), j.get('status'), j.get('date')] for q in s.get('injuries') or [] for j in q.get('injuries') or []]
    r['quinteto'] = [[(q.get('team') or {}).get('id'), (a.get('athlete') or {}).get('id')] for q in (s.get('boxscore') or {}).get('players') or [] for z in q.get('statistics') or [] for a in z.get('athletes') or [] if a.get('starter')]
    return r


if __name__ == '__main__':
    t0 = ahora(); E = {}
    for d in (t0 - timedelta(hours=8), t0 + timedelta(hours=16)):   # el día de ESPN va con la hora del este
        for ev in (get(f'{S}/scoreboard?dates={d:%Y%m%d}&limit=100') or {}).get('events') or []: E[ev['id']] = ev
    P = []
    for ev in E.values():
        t = datetime.fromisoformat(ev['date'].replace('Z', '+00:00')); f = f'{D}/{t:%Y-%m}/{ev["id"]}.json.gz'
        if 2 <= (t - t0).total_seconds() / 60 <= VENT and not os.path.exists(f): P.append((t, f, ev))
    print(t0.isoformat(timespec='minutes'), len(E), 'partidos en el marcador;', len(P), 'por leer', flush=True)
    for t, f, ev in sorted(P, key=lambda x: x[0]):
        time.sleep(max(0, (t - timedelta(minutes=ANTES) - ahora()).total_seconds())); r = foto(ev); os.makedirs(os.path.dirname(f), exist_ok=True)
        with gzip.open(f, 'wt') as o: json.dump(r, o, separators=(',', ':'))
        print(r['leido'], r['n'], {k: len(v) for k, v in r['props'].items()}, len(r['lesiones']), 'lesiones', len(r['quinteto']), 'titulares', flush=True)
