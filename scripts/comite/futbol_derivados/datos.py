"""Descargas para futbol_derivados (se ejecuta en Actions). Uso: python3 datos.py <etapa> <dir>
  kalshi_artefacto  recorta a fútbol el artefacto del run kalshi-comite 48197331632 (ya descargado por el comité)
  sonda             ¿hay precio gratuito de derivados en ESPN (propBets de DraftKings), Kalshi (series de fútbol) y fútbol sala/playa?
"""
import sys, os, json, gzip, re, time, subprocess, zipfile, urllib.request, urllib.error, collections
ET, DIR = sys.argv[1], sys.argv[2]


def get(u, n=4):
    for i in range(n):
        try:
            r = urllib.request.Request(u, headers={'User-Agent': 'betpro-biblioteca/1.0', 'Accept': 'application/json', 'Accept-Encoding': 'gzip'})
            with urllib.request.urlopen(r, timeout=40) as f:
                b = f.read()
                return json.loads(gzip.decompress(b) if b[:2] == b'\x1f\x8b' else b)
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504): return {'_http': e.code}
        except Exception as e:
            err = str(e)
        time.sleep(3 * 2 ** i)
    return {'_http': 'fallo'}


FUT = re.compile(r'EPL|LALIGA|UCL|UEL|UECL|BUNDES|SERIEA|SERIEB|LIGUE|MLS|SOCC|FIFA|LIGA|EFL|EREDI|COPA|NWSL|SAUDI|INTLF|WCQ|KXWC|BRASIL|COPPA|FACUP|DFB|SUPERLIG|JLEAGUE|KLEAGUE|ALEAGUE|AFCON|EURO|CONCACAF|LIBERT|SUDAM|SCOT|BELG|DENMARK|SWISS|EKSTRA|HNL|CHNSL|ARG|MEX|URY|CHL|COL|PER|ECU|UEFA|FUTSAL|BEACH')

if ET == 'kalshi_artefacto':
    z = f'{DIR}/../k.zip'
    with open(z, 'wb') as f:
        subprocess.run(['gh', 'api', f"repos/{os.environ['GITHUB_REPOSITORY']}/actions/artifacts/16248849407/zip"], stdout=f, check=True)
    zf = zipfile.ZipFile(z); print([(i.filename, i.file_size) for i in zf.infolist()])
    nom = next(i.filename for i in zf.infolist() if 'kalshi_mercados' in i.filename)
    S = collections.Counter(); n = k = 0; ej = {}
    with zf.open(nom) as raw, gzip.open(raw, 'rt') as f, gzip.open(f'{DIR}/kalshi_futbol.jsonl.gz', 'wt') as o:
        for l in f:
            n += 1; m = json.loads(l)
            s = next((str(m[c]) for c in ('serie', 's', 'series', 'series_ticker') if m.get(c)), str(m.get('ticker') or m.get('t') or '')).split('-')[0]
            if n < 4: print(l[:1500])
            S[s] += 1
            if 'soccer' in l.lower() or 'futbol' in l.lower() or FUT.search(s): o.write(l); k += 1; ej.setdefault(s, l[:300])
    json.dump(S.most_common(), open(f'{DIR}/kalshi_series.json', 'w'))
    print(n, k, len(S))
elif ET == 'sonda':
    B = 'https://sports.core.api.espn.com/v2/sports/soccer/leagues'
    for liga, dias in (('eng.1', '20261212-20261214'), ('esp.1', '20260912-20260914'), ('eng.1', '20260214-20260216'), ('fifa.world', '20260620-20260621')):
        e = get(f'https://site.api.espn.com/apis/site/v2/sports/soccer/{liga}/scoreboard?dates={dias}')
        for ev in (e.get('events') or [])[:2]:
            i = ev['id']
            od = get(f'{B}/{liga}/events/{i}/competitions/{i}/odds?limit=50')
            print('==', liga, i, ev.get('name'), ev.get('date'), 'odds', od.get('_http'), [(x.get('provider', {}).get('id'), x.get('provider', {}).get('name'), sorted(x)) for x in od.get('items', [])][:6])
            for x in od.get('items', []):
                pid = x['provider']['id']
                for p in (1, 2, 3, 4):
                    pb = get(f'{B}/{liga}/events/{i}/competitions/{i}/odds/{pid}/propBets?limit=100&page={p}')
                    if not pb.get('items'): 
                        print('   prov', pid, 'propBets', pb.get('_http'), pb.get('count')); break
                    if p == 1: print('   prov', pid, 'count', pb.get('count'), json.dumps(pb['items'][0])[:900])
                    print('      tipos', collections.Counter((y.get('type', {}).get('name') or str(y.get('type')))[:50] for y in pb['items']).most_common(40))
                    if p >= pb.get('pageCount', 1): break
    K = 'https://api.elections.kalshi.com/trade-api/v2'
    s = get(f'{K}/series?category=Sports')
    ss = [(x['ticker'], x.get('title')) for x in s.get('series', []) if 'Soccer' in (x.get('tags') or []) or FUT.search(x['ticker'])]
    print('series kalshi futbol', len(ss)); print(ss)
    print('futsal/playa kalshi', [x['title'] for x in s.get('series', []) if re.search('futsal|beach', str(x.get('title')), re.I)])
    sp = get('https://gamma-api.polymarket.com/sports')
    print('poly sports', [x.get('sport') for x in sp if isinstance(x, dict)])
    for t in ('futsal', 'beach-soccer', 'beach soccer'):
        r = get(f'https://gamma-api.polymarket.com/public-search?q={t.replace(" ", "%20")}&limit_per_type=20')
        print('poly busca', t, [(e.get('title'), e.get('volume')) for e in (r.get('events') or [])][:20])
    r = get('https://api.smarkets.com/v3/events/?state=upcoming&type_domain=futsal&limit=20'); print('smk futsal', str(r)[:500])
elif ET == 'espn_props':
    B = 'https://sports.core.api.espn.com/v2/sports/soccer/leagues'
    for liga, dia in (('eng.1', '20261213'), ('eng.1', '20261010'), ('esp.1', '20260920'), ('eng.1', '20260221'), ('eng.1', '20251108'), ('fifa.world', '20260620')):
        e = get(f'https://site.api.espn.com/apis/site/v2/sports/soccer/{liga}/scoreboard?dates={dia}')
        print('==', liga, dia, e.get('_http'), len(e.get('events') or []))
        for ev in (e.get('events') or [])[:1]:
            i = ev['id']; od = get(f'{B}/{liga}/events/{i}/competitions/{i}/odds?limit=50')
            for x in od.get('items', []) or []:
                pid = x['provider']['id']; pb = get(f'{B}/{liga}/events/{i}/competitions/{i}/odds/{pid}/propBets?limit=200')
                print('  ', ev.get('name'), pid, x['provider'].get('name'), 'claves', sorted(x)[:25], 'props', pb.get('_http'), pb.get('count'), collections.Counter((y.get('type', {}).get('name') or '?')[:40] for y in pb.get('items', []) or []).most_common(30))
                if pb.get('items'): print('     ej', json.dumps(pb['items'][0])[:700])
