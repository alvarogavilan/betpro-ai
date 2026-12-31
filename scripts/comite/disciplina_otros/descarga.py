"""SOLO descarga de datos publicos para el estudio «disciplina_otros». Corre en GitHub Actions.
Uso: SALIDA=dir python3 descarga.py f1 | wiki | rugby <ligas> | krugby
f1: Jolpica (sucesor de Ergast): clasificacion y carrera 2010-2026. wiki: paginas de cada Gran Premio (motivo de cada sancion de parrilla).
rugby: ESPN, resumen de cada partido (tarjetas, puntos con minuto y cuotas si las hay). krugby: Kalshi, precios por minuto de los mercados de rugby.
Ritmo lento; ante 403 se para."""
import gzip, json, os, sys, time, urllib.parse, urllib.request, urllib.error
S = os.environ.get('SALIDA', '.'); FIN = time.time() + 38 * 60
def baja(u, pausa=0.4):
    for k in range(5):
        try:
            r = urllib.request.Request(u, headers={'User-Agent': 'estudio-deportivo/1.0'})
            d = json.load(urllib.request.urlopen(r, timeout=60)); time.sleep(pausa); return d
        except urllib.error.HTTPError as e:
            if e.code in (401, 403): print('alto', e.code, u[:120]); return None
            if e.code == 404: return None
            time.sleep(float(e.headers.get('Retry-After') or 0) + 8 * (k + 1))
        except Exception as e: print('fallo', type(e).__name__, u[:120]); time.sleep(5 * (k + 1))
    return None
def f1():
    B = 'https://api.jolpi.ca/ergast/f1'; out = gzip.open(f'{S}/discip__f1_jolpica.jsonl.gz', 'wt'); n = 0
    for y in range(2026, 2009, -1):
        for q in ('results', 'qualifying'):
            o, tot = 0, 1
            while o < tot and time.time() < FIN:
                d = baja(f'{B}/{y}/{q}.json?limit=100&offset={o}', 4.5)
                if not d: break
                m = d['MRData']; tot = int(m['total'])
                for R in m['RaceTable']['Races']:
                    for x in R.get('Results' if q == 'results' else 'QualifyingResults', []):
                        out.write(json.dumps(dict(q=q, y=y, r=int(R['round']), n=R['raceName'], c=R['Circuit']['circuitId'], f=R['date'], h=R.get('time'),
                            d=x['Driver']['driverId'], t=x['Constructor']['constructorId'], g=x.get('grid'), p=x['position'], pt=x.get('positionText'), s=x.get('status'), pu=x.get('points'),
                            q1=x.get('Q1'), q2=x.get('Q2'), q3=x.get('Q3'))) + '\n'); n += 1
                o += 100
        print(y, n)
    out.close()
def wiki():
    c = {}
    for y in range(2014, 2027):
        d = baja(f'https://api.jolpi.ca/ergast/f1/{y}.json?limit=100', 4)
        for R in (d or {}).get('MRData', {}).get('RaceTable', {}).get('Races', []): c[f"{y} {R['raceName']}"] = (y, int(R['round']))
    T = list(c); out = gzip.open(f'{S}/discip__f1_wiki.jsonl.gz', 'wt')
    for i in range(0, len(T), 10):
        q = urllib.parse.urlencode(dict(action='query', prop='revisions', rvprop='content', rvslots='main', format='json', redirects=1, formatversion=2, titles='|'.join(T[i:i + 10])))
        d = baja('https://en.wikipedia.org/w/api.php?' + q, 5)
        if not d: print('sin', i); continue
        red = {x['to']: x['from'] for x in d['query'].get('redirects', [])}
        for p in d['query']['pages']:
            t = p['title']; k = t if t in c else red.get(t)
            if 'revisions' in p: out.write(json.dumps(dict(t=t, k=c.get(k), w=p['revisions'][0]['slots']['main']['content'])) + '\n')
            else: print('falta', t)
    out.close()
def rugby(ligas):
    B = 'https://site.api.espn.com/apis/site/v2/sports/'
    for L in ligas.split(','):
        nom = L.replace('/', '_'); out = gzip.open(f'{S}/discip__{nom}.jsonl.gz', 'wt'); vis = set(); n = 0
        for y in range(2026, 2012, -1):
            for m in range(12, 0, -1):
                if time.time() > FIN: break
                d = baja(f'{B}{L}/scoreboard?dates={y}{m:02d}01-{y}{m:02d}31&limit=300', 0.3)
                for e in (d or {}).get('events', []):
                    if e['id'] in vis or e.get('status', {}).get('type', {}).get('state') != 'post': continue
                    vis.add(e['id']); s = baja(f'{B}{L}/summary?event={e["id"]}', 0.25) or {}
                    r = dict(id=e['id'], t=e['date'], n=e['name'], sb=e['competitions'][0])
                    for k in ('keyEvents', 'commentary', 'plays', 'scoringPlays', 'pickcenter', 'odds', 'details'):
                        if s.get(k): r[k] = s[k]
                    h = (s.get('header') or {}).get('competitions') or [{}]
                    r['hd'] = h[0].get('details'); r['claves'] = list(s)
                    if n < 2: r['entero'] = s
                    out.write(json.dumps(r, separators=(',', ':')) + '\n'); n += 1
            print(L, y, n, flush=True)
        out.close()
def krugby():
    B = 'https://api.elections.kalshi.com/trade-api/v2'; se = []; cur = ''
    d = baja(f'{B}/series?category=Sports') or {}
    se = [x['ticker'] for x in d.get('series') or [] if any(w in (x['title'] + x['ticker']).lower() for w in ('rugby', 'nrl', 'six nations', 'afl '))]
    print(se); out = gzip.open(f'{S}/discip__kalshi_rugby.jsonl.gz', 'wt')
    from datetime import datetime
    ts = lambda s: int(datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp())
    cen = lambda q: None if not q else (q.get('close_dollars') if q.get('close_dollars') is not None else q.get('close'))
    for x in se:
        for ruta, q in (('/historical/markets', {}), ('/markets', {'status': 'settled'})):
            cur = ''; n = 0
            while time.time() < FIN:
                d = baja(f'{B}{ruta}?' + urllib.parse.urlencode(dict(series_ticker=x, limit=1000, cursor=cur, **q))) or {}
                for m in d.get('markets') or []:
                    e = ts(m['close_time'])
                    u = f'{B}/historical/markets/{m["ticker"]}/candlesticks' if 'hist' in ruta else f'{B}/series/{x}/markets/{m["ticker"]}/candlesticks'
                    v = (baja(f'{u}?start_ts={e - 4 * 3600}&end_ts={e}&period_interval=1', 0.15) or {}).get('candlesticks') or []
                    out.write(json.dumps(dict(k=m['ticker'], s=x, n=m.get('yes_sub_title'), t=m.get('title'), y=m.get('result'), c=m['close_time'], o=m.get('occurrence_datetime') or m.get('expected_expiration_time'), l=m.get('floor_strike'),
                        v=[[z['end_period_ts'], cen(z.get('yes_bid')), cen(z.get('yes_ask'))] for z in v])) + '\n'); n += 1
                cur = d.get('cursor') or ''
                if not cur or not d.get('markets'): break
            print(x, ruta, n, flush=True)
    out.close()
{'f1': f1, 'wiki': wiki, 'krugby': krugby}[sys.argv[1]]() if sys.argv[1] != 'rugby' else rugby(sys.argv[2])
