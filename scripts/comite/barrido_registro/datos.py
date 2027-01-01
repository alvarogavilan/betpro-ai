"""Datos del barrido del registro mundial (22/12/2026). Se ejecuta en GitHub Actions (red abierta). Solo fuentes gratis,
públicas y sin registro. Etapas:
  nhl_juegos : NHL stats REST /game → todos los partidos con hora de inicio (ET), equipos y marcador        → nhl_juegos.json.gz
  nhl_goles  : NHL api-web gamecenter/<id>/landing → goles de cada partido (periodo, minuto, situación,
               «empty-net»), 2010-11 … 2026-27, liga regular y eliminatorias                               → nhl_goles.jsonl.gz
  aire       : Open-Meteo Air Quality (CAMS global) horario en cada estadio MLB con partidos 2022-2026:
               PM2,5, CO, ozono                                                                              → aire_mlb.json.gz
Uso: python3 -I datos.py <etapa> <dir_salida> [estadios.json]"""
import sys, os, json, gzip, time, urllib.request, urllib.error, urllib.parse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

ETAPA, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
T0 = time.time(); HTTP = Counter()
CAB = {'User-Agent': 'research-client/1.0', 'Accept': 'application/json', 'Accept-Encoding': 'gzip'}


def log(*a): print(f'[{(time.time() - T0) / 60:6.1f} min]', *a, flush=True)


def get(url, n=6):
    host = urllib.parse.urlparse(url).netloc
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=90) as r:
                b = r.read(); HTTP[host + ' ok'] += 1
                if b[:2] == b'\x1f\x8b': b = gzip.decompress(b)
                return json.loads(b)
        except urllib.error.HTTPError as e:
            HTTP[f'{host} {e.code}'] += 1
            if e.code == 404: return None
            if e.code == 429: time.sleep(30 * (i + 1)); continue
            time.sleep(min(60, 2 ** i))
        except Exception:
            HTTP[host + ' exc'] += 1; time.sleep(min(30, 2 ** i))
    return None


if ETAPA == 'nhl_juegos':
    R = []
    for se in range(2010, 2027):
        for u in (f'https://api.nhle.com/stats/rest/en/game?cayenneExp=season={se}{se + 1}',
                  f'https://api.nhle.com/stats/rest/en/game?cayenneExp=season%3D{se}{se + 1}'):
            d = get(u); dat = (d or {}).get('data') or []
            if dat: break
        if not dat:   # alternativa: calendario por días de api-web (una petición por semana)
            from datetime import date, timedelta
            dd = date(se, 9, 15)
            while dd < date(se + 1, 7, 1):
                w = get(f'https://api-web.nhle.com/v1/schedule/{dd.isoformat()}') or {}
                for gw in w.get('gameWeek') or []:
                    for g in gw.get('games') or []:
                        dat.append({'id': g.get('id'), 'season': g.get('season'), 'gameType': g.get('gameType'), 'gameDate': gw.get('date'),
                                    'startTimeUTC': g.get('startTimeUTC'), 'easternUTCOffset': g.get('easternUTCOffset'),
                                    'homeTeamId': (g.get('homeTeam') or {}).get('id'), 'visitingTeamId': (g.get('awayTeam') or {}).get('id'),
                                    'homeScore': (g.get('homeTeam') or {}).get('score'), 'visitingScore': (g.get('awayTeam') or {}).get('score')})
                dd += timedelta(days=7)
        R += dat; log('temporada', se, len(dat), dict(HTTP))
    with gzip.open(os.path.join(OUT, 'nhl_juegos.json.gz'), 'wt') as f: json.dump(R, f)
    log('nhl_juegos', len(R), dict(HTTP))

elif ETAPA == 'nhl_goles':
    J = json.load(gzip.open(os.path.join(OUT, 'nhl_juegos.json.gz'), 'rt'))
    ids = sorted({g['id'] for g in J if g.get('gameType') in (2, 3) and 20102011 <= int(g.get('season') or 0) <= 20262027
                  and g.get('homeScore') is not None and str(g.get('gameDate', ''))[:10] < time.strftime('%Y-%m-%d')})
    log('partidos a bajar', len(ids))

    def uno(gid):
        d = get(f'https://api-web.nhle.com/v1/gamecenter/{gid}/landing')
        if not d: return None
        goles = []
        for p in ((d.get('summary') or {}).get('scoring') or []):
            per = (p.get('periodDescriptor') or {}).get('number')
            for g in p.get('goals') or []:
                goles.append([per, g.get('timeInPeriod'), g.get('situationCode'), g.get('strength'), g.get('goalModifier'), g.get('isHome'),
                              g.get('homeScore'), g.get('awayScore')])
        return {'id': gid, 'st': d.get('gameState'), 'lp': (d.get('periodDescriptor') or {}).get('periodType'), 'g': goles,
                'h': (d.get('homeTeam') or {}).get('abbrev'), 'a': (d.get('awayTeam') or {}).get('abbrev'), 'ini': d.get('startTimeUTC')}

    out = []
    with ThreadPoolExecutor(8) as ex:
        for i, r in enumerate(ex.map(uno, ids)):
            if r: out.append(r)
            if i % 2000 == 0: log('landing', i, len(out), dict(HTTP))
    with gzip.open(os.path.join(OUT, 'nhl_goles.jsonl.gz'), 'wt') as f:
        for r in out: f.write(json.dumps(r, separators=(',', ':')) + '\n')
    log('nhl_goles', len(out), dict(HTTP))

elif ETAPA == 'aire':
    E = json.load(open(sys.argv[3]))
    R = {}
    for v, e in E.items():
        if e.get('lat') is None: continue
        k = f"{round(e['lat'], 3)},{round(e['lon'], 3)}"
        if k in R: continue
        H = {}
        for a0, a1 in (('2022-08-01', '2023-12-31'), ('2024-01-01', '2025-06-30'), ('2025-07-01', '2026-11-30')):
            d = get(f"https://air-quality-api.open-meteo.com/v1/air-quality?latitude={e['lat']}&longitude={e['lon']}"
                    f"&hourly=pm2_5,carbon_monoxide,ozone&start_date={a0}&end_date={a1}&timezone=UTC")
            h = (d or {}).get('hourly') or {}
            for c in ('time', 'pm2_5', 'carbon_monoxide', 'ozone'): H.setdefault(c, []).extend(h.get(c) or [])
            time.sleep(1.5)
        R[k] = H; log('aire', e.get('nombre'), len(H.get('time', [])), sum(x is not None for x in H.get('pm2_5', [])))
    with gzip.open(os.path.join(OUT, 'aire_mlb.json.gz'), 'wt') as f: json.dump(R, f)
    log('aire', len(R), dict(HTTP))
