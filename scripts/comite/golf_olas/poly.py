"""Golf · Polymarket: eventos de golf cerrados (gamma, etiqueta golf) y sus operaciones REALES (data-api /trades:
precio pagado, tamaño, lado, resultado). Nunca último precio ni punto medio. Guarda datos/poly/<evento>.json.gz (reanudable).
"""
import os, json, gzip, time, urllib.request, urllib.error, urllib.parse
from concurrent.futures import ThreadPoolExecutor

G, DA = 'https://gamma-api.polymarket.com', 'https://data-api.polymarket.com'
CAB = {'User-Agent': 'betpro-golf/1.0', 'Accept': 'application/json', 'Accept-Encoding': 'gzip'}
T0 = float(os.environ.get("GOLF_T0") or time.time()); LIMITE = 320 * 60


def http(url, n=5):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=45) as r:
                b = r.read()
                if b[:2] == b'\x1f\x8b':
                    b = gzip.decompress(b)
                return json.loads(b)
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and i < n - 1:
                time.sleep((10 if e.code == 429 else 2) * (i + 1)); continue
            return None
        except Exception:
            if i < n - 1:
                time.sleep(2 * (i + 1)); continue
            return None


def trades(cid):
    out, off = [], 0
    while off <= 9500:
        d = http(f'{DA}/trades?' + urllib.parse.urlencode({'market': cid, 'limit': 500, 'offset': off, 'takerOnly': 'true'}))
        if not d:
            break
        out += [[t.get('timestamp'), t.get('price'), t.get('size'), t.get('side'), t.get('outcomeIndex'), t.get('outcome')] for t in d]
        if len(d) < 500:
            break
        off += 500
    return out


def main(DIR, extra):
    d = os.path.join(DIR, 'poly'); os.makedirs(d, exist_ok=True)
    evs, vistos = [], set()
    for slug in ('golf', 'pga-tour', 'pga', 'dp-world-tour', 'liv-golf'):
        off = 0
        while off < 5000:
            r = http(f'{G}/events?' + urllib.parse.urlencode({'tag_slug': slug, 'closed': 'true', 'limit': 50, 'offset': off}))
            if not r:
                break
            for e in r:
                if e['id'] not in vistos:
                    vistos.add(e['id']); evs.append(e)
            if len(r) < 50:
                break
            off += 50
        print(slug, len(evs), flush=True)
    evs = [e for e in evs if (e.get('startDate') or e.get('endDate') or '') >= '2023-01-01']
    print('eventos de golf cerrados', len(evs), flush=True)
    for e in evs:
        if time.time() - T0 > LIMITE:
            print('tiempo agotado'); return
        dest = os.path.join(d, f"{e['id']}.json.gz")
        if os.path.exists(dest):
            continue
        ms = e.get('markets') or []
        with ThreadPoolExecutor(6) as ex:
            trs = list(ex.map(lambda m: trades(m.get('conditionId')), ms))
        out = {'ev': {k: e.get(k) for k in ('id', 'slug', 'title', 'startDate', 'endDate', 'volume')},
               'mercados': [dict({k: m.get(k) for k in ('id', 'conditionId', 'question', 'groupItemTitle', 'outcomes',
                                                       'outcomePrices', 'startDate', 'endDate', 'closedTime', 'umaResolutionStatus',
                                                       'volume')}, trades=t) for m, t in zip(ms, trs)]}
        with gzip.open(dest, 'wt') as f:
            json.dump(out, f)
        print(' ', e['id'], (e.get('title') or '')[:60], len(ms), 'mercados', sum(len(t) for t in trs), 'trades', flush=True)
