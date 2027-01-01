"""Críquet: datos en directo (solo lectura, APIs públicas sin clave).
  python3 descarga.py espn <dir> <desde AAAAMMDD> <hasta AAAAMMDD> [máx. partidos]
      calendario por día (scorepanel) y bola a bola de ESPN con la hora de cada bola (overs limitados)
  python3 descarga.py kalshi <dir> [máx. mercados]
      mercados liquidados de las series de críquet y velas de 1 minuto (compra, venta, último) de −3 h a +11 h del inicio"""
import sys, os, json, gzip, re, time, urllib.request, urllib.error, urllib.parse, datetime as dt
from concurrent.futures import ThreadPoolExecutor
CAB = {'User-Agent': 'research-client/1.0', 'Accept': 'application/json', 'Accept-Encoding': 'gzip'}
T0 = time.time(); LIM = 60 * float(os.environ.get('MINUTOS', '200'))
COD = {}


def js(url, n=5):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=60) as r:
                b = r.read()
                if b[:2] == b'\x1f\x8b': b = gzip.decompress(b)
                return json.loads(b)
        except urllib.error.HTTPError as e:
            COD[e.code] = COD.get(e.code, 0) + 1
            if e.code in (400, 401, 403, 404, 410): return None
            time.sleep((20 if e.code == 429 else 2) * (i + 1))
        except Exception:
            COD['exc'] = COD.get('exc', 0) + 1; time.sleep(2 * (i + 1))
    return None


def espn(out, d1, d2, maxp):
    A, B = 'https://site.api.espn.com/apis/site/v2/sports/cricket', 'https://site.web.api.espn.com/apis/site/v2/sports/cricket'
    f = lambda s: dt.date(int(s[:4]), int(s[4:6]), int(s[6:]))
    dias = [f(d1) + dt.timedelta(i) for i in range((f(d2) - f(d1)).days + 1)]
    EV = {}
    def dia(d):
        r = js(f'{A}/scorepanel?dates={d:%Y%m%d}') or {}
        o = []
        for s in r.get('scores') or []:
            L = (s.get('leagues') or [{}])[0]
            for e in s.get('events') or []:
                c = (e.get('competitions') or [{}])[0]; st = ((e.get('status') or c.get('status') or {}).get('type') or {})
                o.append(dict(id=str(e.get('id')), lid=str(L.get('id')), liga=L.get('name'), nombre=e.get('name'), fecha=e.get('date'), estado=st.get('name') or st.get('description'),
                              clase=c.get('class'), sede=(c.get('venue') or {}).get('fullName'), nota=(c.get('status') or {}).get('summary'),
                              eq=[dict(id=t.get('id'), n=(t.get('team') or {}).get('displayName'), o=t.get('order'), w=t.get('winner'), s=t.get('score')) for t in c.get('competitors') or []]))
        return o
    with ThreadPoolExecutor(5) as ex:
        for o in ex.map(dia, dias):
            for e in o: EV[e['id']] = e
    with gzip.open(f'{out}/espn_partidos.jsonl.gz', 'wt') as g:
        for e in EV.values(): g.write(json.dumps(e, ensure_ascii=False) + '\n')
    print('partidos', len(EV), 'min', round((time.time() - T0) / 60, 1), flush=True)
    lim = [e for e in EV.values() if not re.search(r'test|first.?class|multi|3.day|4.day', json.dumps(e['clase'] or {}), re.I)]
    print('de overs limitados', len(lim), flush=True)
    if maxp: lim = lim[len(lim) // 2:][:maxp]
    vis = [0]
    def bolas(e):
        if time.time() - T0 > LIM: return e['id'], None
        o = []
        for per in (1, 2):
            pag = 1
            while pag < 40:
                r = js(f"{B}/{e['lid']}/playbyplay?contentorigin=espn&event={e['id']}&page={pag}&period={per}&section=cricinfo") or {}
                c = r.get('commentary') or {}
                if maxp and not vis[0] and c.get('items'):
                    vis[0] = 1; print(json.dumps(c['items'][3])[:4000], flush=True)
                for x in c.get('items') or []:
                    ov, inn, dis = x.get('over') or {}, x.get('innings') or {}, x.get('dismissal') or {}
                    o.append([per, x.get('id'), x.get('bbbTimestamp'), x.get('sequence'), ov.get('overs'), ov.get('ball'), (x.get('playType') or {}).get('id'), x.get('scoreValue'),
                              int(bool(dis.get('dismissal'))), inn.get('runs'), inn.get('wickets'), inn.get('target'), inn.get('remainingBalls'), inn.get('totalOvers') or inn.get('overLimit'),
                              ((x.get('batsman') or {}).get('athlete') or {}).get('id'), ((x.get('bowler') or {}).get('athlete') or {}).get('id'), (x.get('team') or {}).get('id')])
                if not c.get('items') or pag >= int(c.get('pageCount') or 0): break
                pag += 1
            if not o: break
        return e['id'], o
    n = k = 0
    with gzip.open(f'{out}/espn_bolas.jsonl.gz', 'wt') as g, ThreadPoolExecutor(8) as ex:
        for i, o in ex.map(bolas, lim):
            n += 1
            if o: g.write(json.dumps([i, o], separators=(',', ':')) + '\n'); k += 1
            if n % 200 == 0: print(n, 'con bolas', k, COD, round((time.time() - T0) / 60, 1), flush=True)
    print('fin', n, 'con bolas', k, COD, flush=True)


def kalshi(out, maxm):
    K = 'https://api.elections.kalshi.com/trade-api/v2'
    q = lambda p, **a: K + p + '?' + urllib.parse.urlencode({k: v for k, v in a.items() if v is not None})
    S = [s for s in (js(q('/series', category='Sports')) or {}).get('series') or []
         if re.search(r'cricket|\bt20\b|\bodi\b|\bipl\b|big bash|the hundred|innings|wicket', (s.get('title') or '') + ' ' + ' '.join(s.get('tags') or []), re.I) or re.search(r'T20|ODI|IPL|BBL|CRICKET|PSL|SA20|TESTMATCH|HUNDRED', s['ticker'])]
    print('series', [(s['ticker'], s.get('title')) for s in S], flush=True)
    def pag(p, clave, **a):
        o, cur = [], None
        for _ in range(100):
            d = js(q(p, cursor=cur, **a)) or {}
            o += d.get(clave) or []; cur = d.get('cursor')
            if not cur: break
        return o
    M = {}
    for s in S:
        ms = pag('/markets', 'markets', series_ticker=s['ticker'], status='settled', limit=1000) + pag('/historical/markets', 'markets', series_ticker=s['ticker'], limit=1000)
        for m in ms: M[m['ticker']] = dict(m, serie=s['ticker'])
        print(s['ticker'], s.get('title'), len(ms), flush=True)
    CL = ('ticker', 'event_ticker', 'serie', 'title', 'subtitle', 'yes_sub_title', 'result', 'settlement_value', 'settlement_value_dollars', 'open_time', 'close_time', 'occurrence_datetime', 'expected_expiration_time',
          'volume', 'volume_fp', 'floor_strike', 'strike_type')
    with gzip.open(f'{out}/kalshi_mercados.jsonl.gz', 'wt') as g:
        for m in M.values(): g.write(json.dumps({k: m.get(k) for k in CL if m.get(k) is not None}) + '\n')
    MES = {m: i + 1 for i, m in enumerate('JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split())}
    ts = lambda s: dt.datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()
    def ini(m):
        x = re.search(r'-(\d\d)([A-Z]{3})(\d\d)(\d\d)(\d\d)', m['event_ticker'])
        if x and x[2] in MES:
            from zoneinfo import ZoneInfo
            try: return dt.datetime(2000 + int(x[1]), MES[x[2]], int(x[3]), int(x[4]), int(x[5]), tzinfo=ZoneInfo('America/New_York')).timestamp()
            except Exception: pass
        z = m.get('occurrence_datetime') or m.get('expected_expiration_time') or m.get('close_time')
        return ts(z) - 6 * 3600
    num = lambda d, k: (d or {}).get(k + '_dollars', (d or {}).get(k))
    vis = [0]
    def velas(m):
        if time.time() - T0 > LIM or float(m.get('volume_fp') or m.get('volume') or 0) <= 0: return m['ticker'], None, None
        a = int(ini(m)) - 3 * 3600; b = int(min(a + 14 * 3600, ts(m['close_time']) + 600)) if m.get('close_time') else a + 14 * 3600
        if b <= a: return m['ticker'], None, None
        for p in (f"/series/{m['serie']}/markets/{m['ticker']}/candlesticks", f"/historical/markets/{m['ticker']}/candlesticks"):
            d = js(q(p, start_ts=a, end_ts=b, period_interval=1)) or {}
            c = d.get('candlesticks') or []
            if c:
                if not vis[0]: vis[0] = 1; print(json.dumps(c[len(c) // 2]), flush=True)
                return m['ticker'], a, [[(x['end_period_ts'] - a) // 60, num(x.get('yes_bid'), 'close'), num(x.get('yes_ask'), 'close'), num(x.get('yes_ask'), 'high'), num(x.get('yes_bid'), 'low'), num(x.get('price'), 'close'),
                                         x.get('volume_fp', x.get('volume'))] for x in c]
        return m['ticker'], a, None
    L = [m for m in M.values() if m['serie'] != 'KXIPL']
    if maxm: L = L[::max(1, len(L) // maxm)]
    n = k = 0
    with gzip.open(f'{out}/kalshi_velas.jsonl.gz', 'wt') as g, ThreadPoolExecutor(6) as ex:
        for t, a, c in ex.map(velas, L):
            n += 1
            if c: g.write(json.dumps([t, a, c], separators=(',', ':')) + '\n'); k += 1
            if n % 500 == 0: print(n, 'con velas', k, COD, round((time.time() - T0) / 60, 1), flush=True)
    print('fin', n, 'con velas', k, COD, flush=True)


if __name__ == '__main__':
    os.makedirs(sys.argv[2], exist_ok=True)
    if sys.argv[1] == 'espn': espn(sys.argv[2], sys.argv[3], sys.argv[4], int(sys.argv[5]) if len(sys.argv) > 5 else 0)
    else: kalshi(sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 0)
