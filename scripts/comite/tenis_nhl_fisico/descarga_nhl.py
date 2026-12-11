"""NHL físico · descarga (GitHub Actions; la NHL API no responde desde el contenedor).
1) Porteros por partido (api.nhle.com/stats, goalie/summary isGame=true), temporadas 2007-08 … 2026-27, regular y playoffs:
   gameId, fecha, equipo, rival, casa/fuera, titular (gamesStarted), minutos, tiros, goles → nhl_porteros.csv.gz
2) Calendario con hora de inicio (api-web.nhle.com/v1/schedule/AAAA-MM-DD, semana a semana) desde 2024-09 → nhl_calendario.csv.gz
Uso: python3 descarga_nhl.py <dir_salida>"""
import sys, os, json, time, urllib.request, urllib.parse, urllib.error
from datetime import date, timedelta
import pandas as pd

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
CAB = {'User-Agent': 'Mozilla/5.0 (investigacion)', 'Accept': 'application/json'}


def get(url, n=6):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=60) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            print('HTTP', e.code, url[:160], flush=True)
        except Exception as e:
            print('error', type(e).__name__, url[:160], flush=True)
        time.sleep(2 * 2 ** i)
    return None


filas = []
for y in range(2007, 2027):
    sid = f'{y}{y + 1}'
    for gt in (2, 3):
        start = 0
        while True:
            q = urllib.parse.urlencode({'isAggregate': 'false', 'isGame': 'true', 'start': start, 'limit': 100,
                                        'sort': json.dumps([{'property': 'gameDate', 'direction': 'ASC'}, {'property': 'playerId', 'direction': 'ASC'}]),
                                        'cayenneExp': f'seasonId={sid} and gameTypeId={gt}'})
            js = get('https://api.nhle.com/stats/rest/en/goalie/summary?' + q)
            dat = (js or {}).get('data') or []
            for x in dat:
                filas.append(dict(temporada=sid, tipo=gt, gameId=x.get('gameId'), fecha=x.get('gameDate'), playerId=x.get('playerId'),
                                  portero=x.get('goalieFullName'), equipo=x.get('teamAbbrev'), rival=x.get('opponentTeamAbbrev'),
                                  casa=x.get('homeRoad'), titular=x.get('gamesStarted'), toi=x.get('timeOnIce'), tiros=x.get('shotsAgainst'),
                                  goles=x.get('goalsAgainst'), decision=x.get('decision')))
            total = (js or {}).get('total') or 0
            start += 100
            if not dat or start >= total: break
            time.sleep(0.1)
        print('porteros', sid, gt, 'filas acumuladas', len(filas), flush=True)
pd.DataFrame(filas).to_csv(os.path.join(OUT, 'nhl_porteros.csv.gz'), index=False)

cal, vistos = [], set()
d = date(2024, 9, 20)
while d <= date.today() + timedelta(days=2):
    js = get(f'https://api-web.nhle.com/v1/schedule/{d.isoformat()}')
    for wk in (js or {}).get('gameWeek') or []:
        for g in wk.get('games') or []:
            if g.get('id') in vistos: continue
            vistos.add(g.get('id'))
            cal.append(dict(gameId=g.get('id'), fecha=wk.get('date'), tipo=g.get('gameType'), inicio_utc=g.get('startTimeUTC'),
                            casa=(g.get('homeTeam') or {}).get('abbrev'), fuera=(g.get('awayTeam') or {}).get('abbrev'),
                            g_casa=(g.get('homeTeam') or {}).get('score'), g_fuera=(g.get('awayTeam') or {}).get('score'),
                            estado=g.get('gameState'), final=(g.get('gameOutcome') or {}).get('lastPeriodType'),
                            sede=(g.get('venue') or {}).get('default')))
    d += timedelta(days=7)
pd.DataFrame(cal).to_csv(os.path.join(OUT, 'nhl_calendario.csv.gz'), index=False)
print('calendario', len(cal), flush=True)
