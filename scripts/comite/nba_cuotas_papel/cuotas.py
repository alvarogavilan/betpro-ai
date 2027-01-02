"""Papel, sin Telegram: lo que se sabe ANTES y justo al empezar cada partido de la NBA y del universitario masculino, con la hora exacta de la lectura (API abierta de ESPN).
NBA, 12 min antes: cuotas de jugador, línea, parte de lesiones y quintetos (examen de PP1 y PP2, ola6/nba_props).
Universitario, 12 min antes y 4 min después: línea, parte de lesiones y quinteto (bajas que la línea no cuenta, ola6/ncaab_bajas).
Uso: cuotas.py <carpeta> [minutos en marcha]   Ficheros: <liga>/<AAAA-MM-DD>/<id>_<momento>.json.gz; cada 30 min sube lo nuevo si la carpeta es un repositorio."""
import sys, os, json, gzip, time, subprocess, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
D = sys.argv[1]; DUR = float(sys.argv[2]) if len(sys.argv) > 2 else 330
LIGAS = {'nba': dict(momentos=(-12,), props=True, q=''), 'mens-college-basketball': dict(momentos=(-12, 4), props=False, q='&groups=50')}
C = 'https://sports.core.api.espn.com/v2/sports/basketball/leagues/'; S = 'https://site.api.espn.com/apis/site/v2/sports/basketball/'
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


def foto(liga, ev, mom):
    e = ev['id']; c = ev['competitions'][0]
    r = dict(e=e, t=ev['date'], mom=mom, leido=ahora().isoformat(timespec='seconds'), n=ev.get('shortName'), eq=[[k['homeAway'], k['team']['id'], k['team'].get('abbreviation')] for k in c['competitors']], linea=[], props={})
    for o in (get(f'{C}{liga}/events/{e}/competitions/{e}/odds?limit=50') or {}).get('items') or []:
        p = o.get('provider') or {}
        r['linea'].append([p.get('id'), p.get('name'), o.get('spread'), o.get('overUnder'), o.get('overOdds'), o.get('underOdds')]); ref = (o.get('propBets') or {}).get('$ref') if LIGAS[liga]['props'] and 'live' not in (p.get('name') or '').lower() else None
        F, g = [], 1
        while ref:
            d = get(ref + ('&' if '?' in ref else '?') + f'limit=1000&page={g}') or {}; F += [f for f in map(fila, d.get('items') or []) if f[3] is not None or f[4] is not None]
            if g >= (d.get('pageCount') or 1): break
            g += 1
        if F: r['props'][str(p.get('id'))] = F
    s = get(f'{S}{liga}/summary?event={e}') or {}
    r['lesiones'] = [[(q.get('team') or {}).get('id'), (j.get('athlete') or {}).get('id'), j.get('status'), j.get('date')] for q in s.get('injuries') or [] for j in q.get('injuries') or []]
    r['quinteto'] = [[(q.get('team') or {}).get('id'), (a.get('athlete') or {}).get('id')] for q in (s.get('boxscore') or {}).get('players') or [] for z in q.get('statistics') or [] for a in z.get('athletes') or [] if a.get('starter')]
    r['lista'] = [[(q.get('team') or {}).get('id'), (a.get('athlete') or {}).get('id'), int(bool(a.get('stats'))), a.get('active'), a.get('didNotPlay'), a.get('reason')] for q in (s.get('boxscore') or {}).get('players') or [] for z in q.get('statistics') or [] for a in z.get('athletes') or []]   # quién aparece y si ya ha pisado la pista
    return r


def marcador(liga):
    E = {}
    for d in {f'{x:%Y%m%d}' for x in (ahora() - timedelta(hours=8), ahora() + timedelta(hours=3))}:   # el día de ESPN va con la hora del este
        for ev in (get(f'{S}{liga}/scoreboard?dates={d}&limit=400' + LIGAS[liga]['q']) or {}).get('events') or []: E[ev['id']] = ev
    return E


def subir():
    if os.path.isdir(D + '/.git'):
        subprocess.run('git add -A && (git diff --cached --quiet || git commit -qm "papel baloncesto") && git push -q origin HEAD:nba-cuotas-papel', shell=True, cwd=D)


def una(x):
    liga, ev, mom, f = x
    try:
        r = foto(liga, ev, mom); os.makedirs(os.path.dirname(f), exist_ok=True)
        with gzip.open(f, 'wt') as o: json.dump(r, o, separators=(',', ':'))
        print(r['leido'][11:19], liga[:3], mom, r['n'], {k: len(v) for k, v in r['props'].items()} or '', len(r['linea']), 'líneas', len(r['lesiones']), 'lesiones', len(r['quinteto']), 'titulares', flush=True)
    except Exception as e: print('fallo', ev.get('shortName'), mom, repr(e)[:120], flush=True)


if __name__ == '__main__':
    t0 = time.time(); E = {}; visto = sub = 0
    with ThreadPoolExecutor(6) as ex:
        while time.time() - t0 < DUR * 60:
            if time.time() - visto > 1200:   # marcador cada 20 min, por si cambia una hora
                for l in LIGAS: E[l] = marcador(l) or E.get(l, {})
                visto = time.time(); print(f'{ahora():%H:%M}', {l: len(x) for l, x in E.items()}, flush=True)
            P = []
            for l, x in E.items():
                for ev in x.values():
                    t = datetime.fromisoformat(ev['date'].replace('Z', '+00:00'))
                    for m in LIGAS[l]['momentos']:
                        q = (ahora() - t).total_seconds() / 60 - m; f = f'{D}/{l}/{t:%Y-%m-%d}/{ev["id"]}_{m}.json.gz'
                        if 0 <= q <= 8 and not os.path.exists(f): P.append((l, ev, m, f))
            list(ex.map(una, P))
            if time.time() - sub > 1800: subir(); sub = time.time()
            time.sleep(30)
    subir()
