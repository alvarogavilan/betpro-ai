"""Golf · Polymarket: eventos de golf cerrados (gamma, etiqueta golf) y sus operaciones REALES (data-api /trades:
precio pagado, tamaño, lado, resultado). Nunca último precio ni punto medio. Guarda datos/poly/<evento>.json.gz (reanudable).
"""
import os, json, gzip, time, urllib.request, urllib.error, urllib.parse
from concurrent.futures import ThreadPoolExecutor

G, DA = 'https://gamma-api.polymarket.com', 'https://data-api.polymarket.com'
CAB = {'User-Agent': 'research-client/1.0', 'Accept': 'application/json', 'Accept-Encoding': 'gzip'}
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
    """data-api v2 (la v1 responde 410): /v2/trades?condition=<id> paginado por cursor, de más reciente a más antigua."""
    out, url = [], f'{DA}/v2/trades?' + urllib.parse.urlencode({'condition': cid, 'limit': 1000})
    for _ in range(40):
        js = http(url)
        if not isinstance(js, dict):
            break
        dat = js.get('data') or []
        for x in dat:
            try:
                out.append([int(x['timestamp']), float(x['price']), float(x.get('size') or 0), str(x.get('side')).upper(),
                            int(x.get('outcome_index')) if x.get('outcome_index') is not None else None, x.get('token_id')])
            except Exception:
                continue
        cur = (js.get('pagination') or {}).get('next_cursor')
        if not dat or not cur:
            break
        url = f'{DA}/v2/trades?' + urllib.parse.urlencode({'condition': cid, 'cursor': cur})
    return out


def main(DIR, extra):
    d = os.path.join(DIR, 'poly2'); os.makedirs(d, exist_ok=True)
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
    evs = [e for e in evs if (e.get('startDate') or e.get('endDate') or '') >= '2024-01-01'
           and not any(k in (e.get('title') or '').lower() for k in ('korn ferry', 'lpga', 'liv ', 'liv:', 'champions tour', 'ryder', 'player of the year'))]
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
               'mercados': [dict({k: m.get(k) for k in ('id', 'conditionId', 'question', 'groupItemTitle', 'outcomes', 'clobTokenIds',
                                                       'outcomePrices', 'startDate', 'endDate', 'closedTime', 'umaResolutionStatus',
                                                       'volume')}, trades=t) for m, t in zip(ms, trs)]}
        with gzip.open(dest, 'wt') as f:
            json.dump(out, f)
        print(' ', e['id'], (e.get('title') or '')[:60], len(ms), 'mercados', sum(len(t) for t in trs), 'trades', flush=True)
