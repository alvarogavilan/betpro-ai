"""Sonda: ¿qué props de NFL/NCAAF (yardas de pase, completados, field goals, recepción, 1.ª parte) hay en Kalshi y Polymarket?
Imprime las series de Kalshi de fútbol americano con su nº de mercados liquidados y ejemplos, y los tipos de mercado de los
eventos cerrados de NFL/CFB en Polymarket. Uso: python3 -I sonda.py"""
import json, gzip, re, time, urllib.request, urllib.parse, urllib.error
from collections import Counter
K = 'https://api.elections.kalshi.com/trade-api/v2'
P = 'https://gamma-api.polymarket.com'
CAB = {'User-Agent': 'research-client/1.0', 'Accept': 'application/json', 'Accept-Encoding': 'gzip'}


def get(url, n=4):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=60) as r:
                b = r.read()
                if b[:2] == b'\x1f\x8b': b = gzip.decompress(b)
                return json.loads(b)
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503) and i < n - 1: time.sleep(2 ** i + 1); continue
            print('HTTP', e.code, url[:160], (e.read() or b'')[:200]); return None
        except Exception as e:
            if i < n - 1: time.sleep(2 ** i); continue
            print('ERR', url[:160], e); return None


FUT = re.compile(r'NFL|NCAAF|CFB|COLLEGEFOOT|FOOTBALL', re.I)
PROP = re.compile(r'PASS|YD|YARD|COMP|FG|FIELD|KICK|RECEIV|REC\b|RUSH|1H|HALF|TD|LONG|ATT|INT|SACK|PLAYER', re.I)
print('================ KALSHI ================')
d = get(K + '/series?category=Sports') or {}
ser = d.get('series') or []
print('series deportivas:', len(ser))
fut = [s for s in ser if FUT.search((s.get('ticker') or '') + ' ' + (s.get('title') or '')) and not (s.get('ticker') or '').startswith('KXMVE')]
print('series de fútbol americano:', len(fut))
for s in sorted(fut, key=lambda s: s['ticker']):
    print(f"  {s['ticker']:28s} {s.get('title')!r:70s} tags={s.get('tags')} fee={s.get('fee_type')}/{s.get('fee_multiplier')}")
cand = [s for s in fut if PROP.search(s['ticker'] + ' ' + (s.get('title') or ''))]
print('\ncandidatas a prop/parcial:', len(cand))
for s in sorted(cand, key=lambda s: s['ticker']):
    n, ej, vol = 0, [], 0.0
    for path in ('/markets', '/historical/markets'):
        cur = None
        for pag in range(30):
            q = {'series_ticker': s['ticker'], 'limit': 1000, 'mve_filter': 'exclude'}
            if path == '/markets': q['status'] = 'settled'
            if cur: q['cursor'] = cur
            r = get(K + path + '?' + urllib.parse.urlencode(q)) or {}
            ms = r.get('markets') or []
            n += len(ms)
            for m in ms:
                vol += float(m.get('volume_fp') or m.get('volume') or 0)
            ej += ms[:2] if len(ej) < 4 else []
            cur = r.get('cursor')
            if not cur or not ms: break
    print(f"\n  ## {s['ticker']} ({s.get('title')}): liquidados {n} · volumen total {vol:,.0f}")
    for m in ej[:4]:
        print('     ', json.dumps({k: m.get(k) for k in ('ticker', 'event_ticker', 'title', 'yes_sub_title', 'floor_strike', 'strike_type',
                                                     'open_time', 'close_time', 'result', 'volume_fp', 'volume')})[:400])
    time.sleep(0.2)

print('\n================ POLYMARKET ================')
sp = get(P + '/sports') or []
for x in sp:
    if re.search(r'nfl|cfb|ncaaf|football', str(x.get('sport')), re.I) and not re.search(r'^(efootball|fifa)', str(x.get('sport'))):
        print('sport', x.get('sport'), 'series', x.get('series'), 'tags', x.get('tags'))
        for sid in str(x.get('series') or '').split(','):
            sid = sid.strip()
            if not sid: continue
            tipos, ej, nev, cur, fechas = Counter(), {}, 0, None, []
            for pag in range(40):
                u = f'{P}/events/keyset?series_id={sid}&closed=true&limit=100&order=startDate&ascending=false' + (f'&after_cursor={cur}' if cur else '')
                js = get(u)
                if js is None: break
                evs = js.get('events') or js.get('data') or (js if isinstance(js, list) else [])
                cur = js.get('next_cursor') if isinstance(js, dict) else None
                for e in evs:
                    nev += 1; fechas.append(str(e.get('startDate'))[:10])
                    for m in e.get('markets') or []:
                        t = m.get('sportsMarketType') or '?'
                        tipos[t] += 1
                        if t not in ej or len(ej[t]) < 3: ej.setdefault(t, []).append((m.get('question'), e.get('title'), m.get('volume')))
                if not cur or not evs: break
            print(f'  serie {sid}: eventos cerrados {nev} ({min(fechas) if fechas else "-"}..{max(fechas) if fechas else "-"}) tipos {tipos.most_common()}')
            for t, v in ej.items():
                print('     ', t, v[:3])
for q in ('passing yards', 'field goal', 'receiving yards', 'longest field goal', 'completions', 'first half total'):
    js = get(P + '/public-search?' + urllib.parse.urlencode({'q': q, 'limit_per_type': 20, 'events_status': 'all'}))
    evs = (js or {}).get('events') or []
    print(f'\n búsqueda «{q}»: {len(evs)} eventos')
    for e in evs[:12]:
        print('    ', str(e.get('startDate'))[:10], e.get('title'), '| mercados', len(e.get('markets') or []), '| vol', e.get('volume'), '| closed', e.get('closed'))
