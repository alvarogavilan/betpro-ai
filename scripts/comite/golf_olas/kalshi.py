"""Golf · Kalshi: mercados de golf liquidados + TODAS sus operaciones reales (trades: precio, cantidad, lado del que
toma). Sirve para ver si el precio antes de la 1.ª salida descuenta la ola con más viento. API pública, sin clave.
Guarda datos/kalshi/<serie>/<evento>.json.gz (reanudable). extra: series separadas por comas (vacío = todas las de golf).
"""
import os, json, gzip, time, urllib.request, urllib.error, urllib.parse
from concurrent.futures import ThreadPoolExecutor

K = 'https://api.elections.kalshi.com/trade-api/v2'
CAB = {'User-Agent': 'betpro-golf/1.0', 'Accept': 'application/json'}
T0 = time.time(); LIMITE = 320 * 60
SERIES = ('KXPGAR1LEAD KXPGAR1TOP5 KXPGAR1TOP10 KXPGAR1TOP20 KXPGAR2LEAD KXPGAR2TOP5 KXPGAR2TOP10 KXPGAMAKECUT '
          'KXPGATOP5 KXPGATOP10 KXPGATOP20 KXPGATOP40 KXPGATOUR KXGOLF KXGOLFTOURN KXPGAWIN KXPGAH2H KXGOLFH2H '
          'KXPGA3BALL KXPGA5BALL KXPGAGOLFERSCORE KXPGAROUNDSCORE KXPGAUNDERPAR KXPGALOWSCORE KXPGACUTLINE '
          'KXDPWORLDTOUR KXDPWORLDTOURR1LEAD KXDPWORLDTOURR2LEAD KXDPWORLDTOURMAKECUT KXDPWTTOP5 KXDPWTTOP10 KXDPWTTOP20 '
          'KXDPWTH2H KXDPWT3BALL KXMASTERS KXUSOPEN KXTHEOPEN KXPGA KXMASTERSCUT KXPHOENIXOPEN KXGENESISINVITATIONAL').split()


def get(path, params=None, n=6):
    url = K + path + ('?' + urllib.parse.urlencode(params) if params else '')
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=40) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and i < n - 1:
                time.sleep(2 * (i + 1)); continue
            return None
        except Exception:
            if i < n - 1:
                time.sleep(2 * (i + 1)); continue
            return None


def paginar(path, params, clave):
    cur, out = None, []
    for _ in range(2000):
        p = dict(params)
        if cur:
            p['cursor'] = cur
        d = get(path, p)
        if not d:
            break
        out += d.get(clave) or []
        cur = d.get('cursor')
        if not cur:
            break
    return out


def precio(t):
    v = t.get('yes_price')
    if v is None and t.get('yes_price_dollars') is not None:
        v = round(float(t['yes_price_dollars']) * 100, 2)
    return v


def trades(m):
    tk = m['ticker']
    for path in (('/historical/trades' if m.get('_hist') else '/markets/trades'), '/markets/trades', '/historical/trades'):
        tr = paginar(path, {'ticker': tk, 'limit': 1000}, 'trades')
        if tr:
            return [[t.get('created_time'), precio(t), t.get('count') or t.get('count_fp'), t.get('taker_side')] for t in tr]
    return []


def campos(m):
    return {k: m.get(k) for k in ('ticker', 'event_ticker', 'title', 'subtitle', 'yes_sub_title', 'no_sub_title',
                                  'result', 'open_time', 'close_time', 'expiration_time', 'volume', 'status',
                                  'rules_primary', 'custom_strike', 'floor_strike', 'last_price', '_hist')}


def main(DIR, extra):
    series = [s for s in (extra.split(',') if extra else SERIES) if s]
    for st in series:
        if time.time() - T0 > LIMITE:
            print('tiempo agotado'); return
        d = os.path.join(DIR, 'kalshi', st); os.makedirs(d, exist_ok=True)
        ms = []
        for path in ('/markets', '/historical/markets'):
            p = {'series_ticker': st, 'limit': 1000}
            if path == '/markets':
                p['status'] = 'settled'
            for m in paginar(path, p, 'markets'):
                m['_hist'] = path.startswith('/historical'); ms.append(m)
        pore = {}
        for m in ms:
            pore.setdefault(m.get('event_ticker'), {})[m['ticker']] = m
        print(st, len(ms), 'mercados', len(pore), 'eventos', flush=True)
        for ev, mm in sorted(pore.items()):
            dest = os.path.join(d, f'{ev}.json.gz')
            if os.path.exists(dest):
                continue
            if time.time() - T0 > LIMITE:
                print('tiempo agotado'); return
            lst = list(mm.values())
            with ThreadPoolExecutor(6) as ex:
                trs = list(ex.map(trades, lst))
            out = [dict(campos(m), trades=t) for m, t in zip(lst, trs)]
            with gzip.open(dest, 'wt') as f:
                json.dump(out, f)
            print(' ', ev, len(lst), 'mercados', sum(len(t) for t in trs), 'trades', flush=True)
