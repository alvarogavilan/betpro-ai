"""Sondeo 2: ¿hay líneas de total/hándicap AFL/NRL/Super Rugby en Polymarket, Kalshi, Zenodo, Squiggle (Punters)?"""
import json, urllib.request, urllib.parse, collections, time, zipfile, io, glob
def get(u, t=60):
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'betpro-research'}), timeout=t)
        return json.loads(r.read())
    except Exception as e:
        print('ERR', u[:120], e); return None
# Polymarket: eventos AFL/NRL/rugby (cerrados y abiertos) y tipos de mercado
for q in ['AFL', 'NRL', 'Super Rugby', 'rugby']:
    tipos = collections.Counter(); ejemplos = {}; nev = 0
    for page in range(1, 15):
        j = get(f'https://gamma-api.polymarket.com/public-search?q={urllib.parse.quote(q)}&limit_per_type=50&page={page}&events_status=closed')
        if not j or not j.get('events'): break
        for e in j['events']:
            nev += 1
            for m in e.get('markets', []) or []:
                qq = m.get('question', '')
                k = 'total' if ('O/U' in qq or 'Over' in qq or 'Total' in qq) else ('spread' if ('Spread' in qq or '(-' in qq or '(+' in qq) else 'otro')
                tipos[k] += 1; ejemplos.setdefault(k, (qq, e.get('endDate'), m.get('volume')))
    print('POLY', q, 'eventos', nev, dict(tipos), ejemplos)
# Polymarket: etiquetas deportivas
sp = get('https://gamma-api.polymarket.com/sports')
if sp:
    for s in sp:
        if any(k in json.dumps(s).lower() for k in ('afl', 'nrl', 'rugby')): print('POLY sport', s)
# Kalshi: series deportivas con AFL/NRL/rugby/Australia
j = get('https://api.elections.kalshi.com/trade-api/v2/series?limit=5000')
ser = [s for s in (j or {}).get('series', []) if any(k in (s.get('title', '') + s.get('ticker', '')).upper() for k in ('AFL', 'NRL', 'RUGBY', 'AUSTRAL', 'AUSSIE', 'FOOTY'))]
for s in ser: print('KALSHI', s['ticker'], s['title'])
for t in ['KXAFLGAME', 'KXRUGBYNRLMATCH', 'KXAFLTOTAL', 'KXNRLTOTAL', 'KXAFLSPREAD', 'KXNRLSPREAD']:
    m = get(f'https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker={t}&limit=1000&status=settled')
    ms = (m or {}).get('markets', [])
    print('KALSHI', t, 'liquidados', len(ms), [x.get('title') for x in ms[:3]], [x.get('close_time') for x in ms[:1]], [x.get('close_time') for x in ms[-1:]])
# Zenodo
for q in ['AFL betting odds', 'NRL betting odds', 'australian football odds', 'rugby league odds']:
    z = get('https://zenodo.org/api/records?q=' + urllib.parse.quote(q) + '&size=10')
    for h in (z or {}).get('hits', {}).get('hits', []):
        print('ZENODO', q, '|', h['metadata']['title'][:100], '|', h['metadata'].get('license', {}).get('id'), '|', h['links'].get('self_html'))
# Squiggle Punters (fuente 5): margen y prob implícitos del mercado
for y in [2015, 2020, 2025]:
    t = get(f'https://api.squiggle.com.au/?q=tips;year={y};source=5')
    tt = (t or {}).get('tips', [])
    print('SQUIGGLE punters', y, len(tt), tt[:1])
# Muestra odds-api-io de la biblioteca
for f in glob.glob('muestra/*.zip'):
    z = zipfile.ZipFile(f)
    for n in z.namelist():
        b = z.read(n)
        if any(k in b.lower() for k in (b'afl', b'nrl', b'rugby', b'aussie')):
            print('MUESTRA', n, len(b), [l for l in b.decode('utf-8', 'ignore').splitlines() if 'afl' in l.lower() or 'nrl' in l.lower() or 'rugby' in l.lower()][:5])
        else: print('MUESTRA sin aus', n)
