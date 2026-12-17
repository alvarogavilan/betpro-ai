"""Sonda: qué responde (IBU datacenter, FIS, Open-Meteo, mercados de invierno en Polymarket/Kalshi/Smarkets)."""
import os, json, gzip, re, time
from comun import crudo, js

IBU = 'https://biathlonresults.com/modules/sportapi/api/'


def guarda(DIR, nom, b):
    os.makedirs(os.path.join(DIR, 'sonda'), exist_ok=True)
    gzip.open(os.path.join(DIR, 'sonda', nom + '.gz'), 'wb').write(b if isinstance(b, bytes) else json.dumps(b).encode())


def main(DIR, extra):
    # IBU
    for nom, u in [('ibu_seasons', IBU + 'Seasons'), ('ibu_events', IBU + 'Events?SeasonId=2425&Level=1')]:
        st, b = crudo(u); print(nom, st, len(b), b[:600]); guarda(DIR, nom, b)
    ev = js(IBU + 'Events?SeasonId=2425&Level=1') or []
    if ev:
        e = ev[0]; print('evento', json.dumps(e)[:1500])
        st, b = crudo(IBU + 'Competitions?EventId=' + e['EventId']); print('comp', st, b[:2500]); guarda(DIR, 'ibu_comp', b)
        comps = json.loads(b) if st == 200 else []
        sp = [c for c in comps if c.get('DisciplineId') in ('SP', 'IN')] or comps
        if sp:
            rid = sp[0]['RaceId']
            st, b = crudo(IBU + 'Results?RaceId=' + rid); print('res', st, len(b), b[:3000]); guarda(DIR, 'ibu_res', b)
            for t in ('STTM', 'RNGT', 'CRST', 'FINN', 'S1TM', 'TOTAL'):
                st, b = crudo(IBU + f'AnalyticResults?RaceId={rid}&TypeId={t}'); print('anal', t, st, len(b), b[:800]); guarda(DIR, 'ibu_an_' + t, b)
            for x in ('Weather?RaceId=', 'Reports?RaceId=', 'Race?RaceId=', 'CISBios?IBUId='):
                st, b = crudo(IBU + x + rid); print(x, st, len(b), b[:1500])
    # FIS
    u = ('https://www.fis-ski.com/DB/general/calendar-results.html?eventselection=results&place=&sectorcode=JP&seasoncode=2025'
         '&categorycode=WC&disciplinecode=&gendercode=M&racedate=&racecodex=&nationcode=&seasonmonth=X-2025&saveselection=-1&seasonselection=')
    st, b = crudo(u); print('fis cal', st, len(b)); guarda(DIR, 'fis_cal', b)
    t = b.decode('utf8', 'ignore')
    ids = re.findall(r'eventid=(\d+)', t)[:3]; rids = re.findall(r'raceid=(\d+)', t)[:5]
    print('fis eventid', ids, 'raceid', rids)
    if ids and not rids:
        st, b = crudo(f'https://www.fis-ski.com/DB/general/event-details.html?sectorcode=JP&eventid={ids[0]}&seasoncode=2025')
        t2 = b.decode('utf8', 'ignore'); rids = re.findall(r'raceid=(\d+)', t2)[:5]; print('raceid de evento', rids); guarda(DIR, 'fis_ev', b)
    for rid in rids[:2]:
        st, b = crudo(f'https://www.fis-ski.com/DB/general/results.html?sectorcode=JP&raceid={rid}')
        print('fis res', rid, st, len(b)); guarda(DIR, f'fis_res_{rid}', b)
        t3 = b.decode('utf8', 'ignore'); i = t3.find('Wind'); print(re.sub(r'\s+', ' ', t3[i - 2000:i + 3000]) if i > 0 else 'sin Wind')
    # Open-Meteo
    st, b = crudo('https://archive-api.open-meteo.com/v1/archive?latitude=47.2&longitude=12.6&start_date=2025-01-10&end_date=2025-01-10&hourly=wind_speed_10m,wind_gusts_10m&wind_speed_unit=ms')
    print('openmeteo', st, b[:300])
    # Mercados
    for q in ('biathlon', 'ski jumping', 'ski', 'winter olympics'):
        d = js('https://gamma-api.polymarket.com/public-search?q=' + q.replace(' ', '%20')) or {}
        evs = d.get('events') or []
        print('poly', q, len(evs), [(e.get('title'), e.get('closed'), e.get('endDate')) for e in evs[:15]])
    ser = js('https://api.elections.kalshi.com/trade-api/v2/series?category=Sports') or {}
    s = [(x.get('ticker'), x.get('title')) for x in ser.get('series') or [] if re.search(r'biath|ski|jump|winter|olymp', (x.get('title') or '') + x.get('ticker', ''), re.I)]
    print('kalshi series', len(ser.get('series') or []), s[:50])
    for tk, _ in s[:20]:
        d = js(f'https://api.elections.kalshi.com/trade-api/v2/events?series_ticker={tk}&limit=5') or {}
        print('  kalshi', tk, [(e.get('event_ticker'), e.get('title')) for e in d.get('events') or []])
    now = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
    tipos = {}
    url = f'https://api.smarkets.com/v3/events/?state=upcoming&limit=500&sort=start_datetime,id'
    for _ in range(12):
        d = js(url) or {}
        for e in d.get('events') or []:
            k = e.get('type'); tipos[k] = tipos.get(k, 0) + 1
            if re.search(r'biath|ski|jump|winter', json.dumps(e), re.I):
                print('  smarkets', e.get('name'), e.get('type'), e.get('start_datetime'))
        nx = (d.get('pagination') or {}).get('next_page')
        if not nx:
            break
        url = 'https://api.smarkets.com/v3/events/' + nx
    print('smarkets tipos', tipos)
    st, b = crudo('https://api.smarkets.com/v3/event_types/'); print('smarkets event_types', st, b[:3000])
