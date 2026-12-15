"""¿Publica ESPN el trío arbitral ANTES del salto inicial? Recorre los partidos de hoy y mañana (NCAAB y NBA) aún no
empezados y cuenta cuántos traen ya gameInfo.officials, según las horas que faltan."""
import json, time, datetime as dt, urllib.request
UA = {'User-Agent': 'Mozilla/5.0 research-script'}
def get(u):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30) as r: return json.loads(r.read())
    except Exception as e: return None
ahora = dt.datetime.now(dt.timezone.utc)
for sp, extra in (('mens-college-basketball', '&groups=50'), ('nba', '')):
    B = f'https://site.api.espn.com/apis/site/v2/sports/basketball/{sp}'
    tot = {}
    for d in (ahora.date(), ahora.date() + dt.timedelta(days=1)):
        j = get(f'{B}/scoreboard?dates={d:%Y%m%d}&limit=500{extra}') or {}
        for e in j.get('events', []):
            st = e['status']['type']['state']
            if st != 'pre': continue
            t = dt.datetime.fromisoformat(e['date'].replace('Z', '+00:00')); h = (t - ahora).total_seconds() / 3600
            s = get(f'{B}/summary?event={e["id"]}') or {}
            of = (s.get('gameInfo') or {}).get('officials') or []
            b = '<2h' if h < 2 else '2-6h' if h < 6 else '6-12h' if h < 12 else '12-24h' if h < 24 else '>24h'
            a = tot.setdefault(b, [0, 0]); a[0] += 1; a[1] += bool(of)
            if of and a[1] <= 3: print(sp, e['name'], f'{h:.1f}h', [o.get('displayName') for o in of])
    print(sp, 'partidos sin empezar por horas que faltan: [n, con oficiales] ', tot, flush=True)
