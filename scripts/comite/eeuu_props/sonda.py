"""Sonda: qué conservan ESPN (propBets), Kalshi (operaciones y velas de props) y Polymarket; y rescate del artefacto kalshi-comite.
Uso: sonda.py <dir_salida>"""
import sys, os, json, gzip, time, subprocess, zipfile, urllib.request, urllib.error
OUT = sys.argv[1]


def get(u, h=None):
    try:
        r = urllib.request.Request(u, headers={'User-Agent': 'comite-investigacion/1.0', 'Accept': 'application/json', **(h or {})})
        with urllib.request.urlopen(r, timeout=40) as f:
            b = f.read()
            if f.headers.get('Content-Encoding') == 'gzip':
                b = gzip.decompress(b)
            return json.loads(b)
    except urllib.error.HTTPError as e:
        return {'_err': e.code, '_t': e.read()[:200].decode(errors='replace')}
    except Exception as e:
        return {'_err': repr(e)}
    finally:
        time.sleep(0.25)


def artefacto():
    z = os.path.join('/tmp', 'k.zip')
    with open(z, 'wb') as f:
        subprocess.run(['gh', 'api', f'repos/{os.environ["GITHUB_REPOSITORY"]}/actions/artifacts/16248849407/zip'], stdout=f, check=True)
    zf = zipfile.ZipFile(z)
    print(zf.namelist())
    n = {}
    with zf.open('kalshi_mercados.jsonl.gz') as f, gzip.open(f, 'rt') as g, gzip.open(OUT + '/kalshi_eeuu.jsonl.gz', 'wt') as o:
        for l in g:
            r = json.loads(l)
            if r['sport'] in ('MLB', 'NHL', 'NFL', 'NCAAF') and r['tipo'] != 'futuro':
                n[r['series']] = n.get(r['series'], 0) + 1
                for k in ('series_title', 'fee_type', 'strike_type', 'expected_expiration_time'):
                    r.pop(k, None)
                o.write(json.dumps(r, separators=(',', ':')) + '\n')
    for k, v in sorted(n.items(), key=lambda x: -x[1]):
        print(k, v)


def espn():
    C = 'https://sports.core.api.espn.com/v2/sports'
    for dep, liga, fechas in (('baseball', 'mlb', ['20240615', '20250615', '20260615', '20260915']), ('hockey', 'nhl', ['20241115', '20251115', '20261115', '20261220']),
                              ('football', 'nfl', ['20241110', '20251109', '20261115', '20261220'])):
        for f in fechas:
            ev = get(f'{C}/{dep}/leagues/{liga}/events?dates={f}&limit=5')
            its = ev.get('items') or []
            print('==', liga, f, 'eventos', len(its), ev.get('_err'))
            for it in its[:2]:
                e = it['$ref'].split('/events/')[1].split('?')[0]
                od = get(f'{C}/{dep}/leagues/{liga}/events/{e}/competitions/{e}/odds?limit=50')
                for o in od.get('items') or []:
                    pb = (o.get('propBets') or {}).get('$ref')
                    print(e, o.get('provider', {}).get('id'), o.get('provider', {}).get('name'), 'claves', sorted(o)[:60], 'pb', bool(pb))
                    if pb:
                        d = get(pb.replace('http://', 'https://') + ('&' if '?' in pb else '?') + 'limit=1000')
                        print('   propBets', d.get('count'), d.get('_err'), json.dumps((d.get('items') or [])[:2])[:1500])


def kalshi():
    K = 'https://api.elections.kalshi.com/trade-api/v2'
    print('cutoff', get(K + '/historical/cutoff'))
    for s in ('KXMLBKS', 'KXMLBHR', 'KXMLBTB', 'KXMLBRFI', 'KXNHLGOAL', 'KXNHLSOG', 'KXNHLSAVES'):
        for p in (f'/markets?series_ticker={s}&status=settled&limit=2', f'/historical/markets?series_ticker={s}&limit=2'):
            d = get(K + p)
            m = d.get('markets') or []
            print(s, p[:12], len(m), d.get('_err'), json.dumps(m[:1])[:1300])
            for x in m[:1]:
                h = '/historical' if p.startswith('/hist') else '/markets'
                t = get(f'{K}{h}/trades?ticker={x["ticker"]}&limit=3')
                print('   trades', json.dumps(t)[:500])


def poly():
    G = 'https://gamma-api.polymarket.com'
    for q in ('mlb', 'nhl', 'nfl', 'cfb'):
        d = get(f'{G}/events?tag_slug={q}&closed=true&limit=20&order=volume&ascending=false', {'Accept-Encoding': 'gzip'})
        if isinstance(d, dict):
            print(q, d); continue
        for e in d[:6]:
            print(q, e.get('slug'), len(e.get('markets') or []), [(m.get('sportsMarketType'), m.get('question')[:60]) for m in (e.get('markets') or [])[:12]])


for fn in (artefacto, espn, kalshi, poly):
    try:
        print('#####', fn.__name__); fn()
    except Exception as e:
        print('ERROR', fn.__name__, repr(e))
