"""Sondeo 2: detalle de las fuentes con líneas (ESPN core odds CFL/rugby, Kalshi KXCFLTOTAL, Polymarket CFL O/U, Smarkets rugby)."""
import sys, os, json, time, urllib.request, urllib.parse, collections

OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'research-client'}
def get(u, t=60):
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t); return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        try: return e.code, e.read()[:300]
        except Exception: return e.code, None
    except Exception as e: return str(e)[:80], None
def p(*a): print(*a, flush=True)

# 1) CFL en ESPN core: eventos por temporada y cuotas
B = 'https://sports.core.api.espn.com/v2/sports/football/leagues/cfl'
for y in range(2004, 2027):
    for tp in (2, 3):
        s, j = get(f'{B}/seasons/{y}/types/{tp}/events?limit=300')
        items = (j or {}).get('items', []) if isinstance(j, dict) else []
        line = f'cfl core {y} tipo {tp}: {s} eventos {len(items)}'
        if items and tp == 2:
            ids = [it['$ref'].split('/events/')[1].split('?')[0] for it in items]
            for eid in (ids[len(ids) // 2], ids[-1]):
                s2, o = get(f'{B}/events/{eid}/competitions/{eid}/odds')
                its = (o or {}).get('items', []) if isinstance(o, dict) else []
                line += f' | ev {eid} odds {len(its)}'
                for it in its[:3]:
                    line += f" [{(it.get('provider') or {}).get('name')}: ou {it.get('overUnder')} sp {it.get('spread')} over {it.get('overOdds')} under {it.get('underOdds')} open {json.dumps((it.get('open') or {}).get('total'))[:120]} close {json.dumps((it.get('close') or {}).get('total'))[:120]}]"
            if y in (2015, 2022, 2025):
                json.dump(o, open(f'{OUT}/cfl_odds_{y}.json', 'w'))
        p(line)
        time.sleep(0.2)
for u in ('https://site.api.espn.com/apis/site/v2/sports/football/cfl/scoreboard?dates=20190914',
          'https://site.api.espn.com/apis/site/v2/sports/football/cfl/scoreboard?dates=2019&seasontype=2&week=14',
          'https://site.api.espn.com/apis/site/v2/sports/football/cfl/scoreboard?dates=20190901-20190930&limit=200',
          'https://site.api.espn.com/apis/site/v2/sports/football/cfl/scoreboard?dates=20250913'):
    s, j = get(u); p('cfl scoreboard', u[-40:], s, len((j or {}).get('events', [])) if isinstance(j, dict) else j)

# 2) rugby: cuotas Bet365 completas en ESPN core
for lg, eid in (('270559', '293173'), ('180659', '294258'), ('180659', '596214'), ('267979', '595770')):
    s, o = get(f'https://sports.core.api.espn.com/v2/sports/rugby/leagues/{lg}/events/{eid}/competitions/{eid}/odds')
    its = (o or {}).get('items', []) if isinstance(o, dict) else []
    for it in its:
        to = ((it.get('bettingOdds') or {}).get('teamOdds') or {})
        p(f'rugby {lg} {eid} proveedor {(it.get("provider") or {}).get("name")} claves teamOdds ({len(to)}):', sorted(to.keys()))
        for k in sorted(to):
            if any(x in k.lower() for x in ('total', 'over', 'under', 'points')): p('    ', k, json.dumps(to[k])[:200])
        p('    otras claves item:', sorted(it.keys()))
    json.dump(o, open(f'{OUT}/rugby_odds_{eid}.json', 'w'))
# ¿desde/hasta cuándo hay cuotas Bet365 en rugby? muestreo por temporada
for lg in ('267979', '270559', '270557', '180659', '271937'):
    for y in range(2012, 2027):
        s, j = get(f'https://sports.core.api.espn.com/v2/sports/rugby/leagues/{lg}/seasons/{y}/types/1/events?limit=400')
        items = (j or {}).get('items', []) if isinstance(j, dict) else []
        if not items:
            s, j = get(f'https://sports.core.api.espn.com/v2/sports/rugby/leagues/{lg}/events?dates={y}&limit=400')
            items = (j or {}).get('items', []) if isinstance(j, dict) else []
        ids = [it['$ref'].split('/events/')[1].split('?')[0] for it in items]
        hay = 0; tot = 0
        for eid in ids[:: max(1, len(ids) // 6)][:6]:
            s2, o = get(f'https://sports.core.api.espn.com/v2/sports/rugby/leagues/{lg}/events/{eid}/competitions/{eid}/odds')
            its = (o or {}).get('items', []) if isinstance(o, dict) else []
            if its: hay += 1
            if any('otal' in k for it in its for k in ((it.get('bettingOdds') or {}).get('teamOdds') or {})): tot += 1
            time.sleep(0.1)
        p(f'rugby {lg} {y}: eventos {len(ids)} muestra con cuotas {hay}/6, con total {tot}/6')

# 3) Kalshi CFL
K = 'https://api.elections.kalshi.com/trade-api/v2'
for ser in ('KXCFLTOTAL', 'KXCFLGAME', 'KXCFLSPREAD', 'KXPREMMATCH', 'KXRUGBYGPREMMATCH', 'KXURCMATCH', 'KXFRA14MATCH', 'KXSIXNATIONSMATCH', 'KXEPCRMATCH', 'KXRUGBYESLMATCH'):
    ms = []; cur = ''
    for _ in range(30):
        s, j = get(f'{K}/markets?series_ticker={ser}&limit=1000' + (f'&cursor={cur}' if cur else ''))
        if not isinstance(j, dict): break
        ms += j.get('markets', []); cur = j.get('cursor')
        if not cur: break
    evs = collections.Counter(m.get('event_ticker') for m in ms)
    cierres = sorted(m.get('close_time', '') for m in ms)
    vol = sum(m.get('volume', 0) or 0 for m in ms)
    p(f'kalshi {ser}: mercados {len(ms)} eventos {len(evs)} desde {cierres[0][:10] if cierres else ""} hasta {cierres[-1][:10] if cierres else ""} volumen {vol}')
    for m in ms[:3]: p('    ', m.get('ticker'), '|', m.get('title'), '|', m.get('yes_sub_title'), '| strike', m.get('floor_strike'), m.get('result'), 'vol', m.get('volume'))
    if ser == 'KXCFLTOTAL' and ms:
        json.dump(ms, open(f'{OUT}/kalshi_cfltotal_markets.json', 'w'))
        m = max(ms, key=lambda x: x.get('volume', 0) or 0)
        s, t = get(f'{K}/markets/trades?ticker={m["ticker"]}&limit=20')
        p('    trades', m['ticker'], json.dumps(t)[:800])

# 4) Polymarket CFL (todas las páginas por etiqueta)
evs = []
for closed in ('true', 'false'):
    off = 0
    while True:
        s, j = get(f'https://gamma-api.polymarket.com/events?tag_slug=cfl&limit=100&offset={off}&closed={closed}')
        if not isinstance(j, list) or not j: break
        evs += j; off += 100
        if len(j) < 100: break
ou = [(e, m) for e in evs for m in (e.get('markets') or []) if 'O/U' in (m.get('question') or '')]
p(f'poly cfl eventos {len(evs)} mercados O/U {len(ou)} fechas {min((e.get("endDate") or "z")[:10] for e in evs) if evs else ""} … {max((e.get("endDate") or "")[:10] for e in evs) if evs else ""}')
json.dump(evs, open(f'{OUT}/poly_cfl_events.json', 'w'))
if ou:
    e, m = max(ou, key=lambda x: float(x[1].get('volume') or 0))
    p('   ejemplo', e.get('title'), m.get('question'), m.get('conditionId'), m.get('volume'), m.get('outcomes'), m.get('outcomePrices'), m.get('gameStartTime'))
    s, t = get(f'https://data-api.polymarket.com/trades?market={m["conditionId"]}&limit=20')
    p('   trades', json.dumps(t)[:900])
# rugby en Polymarket: ¿algún O/U?
for tag in ('rugby', 'super-league'):
    off = 0; n = 0; nou = 0
    while off < 3000:
        s, j = get(f'https://gamma-api.polymarket.com/events?tag_slug={tag}&limit=100&offset={off}&closed=true')
        if not isinstance(j, list) or not j: break
        n += len(j); nou += sum(1 for e in j for m in (e.get('markets') or []) if 'O/U' in (m.get('question') or '') or 'Total' in (m.get('question') or ''))
        off += 100
    p(f'poly tag {tag}: eventos {n} mercados O/U {nou}')

# 5) Smarkets: lista completa de mercados de un partido de rugby (¿total de puntos?)
s, j = get('https://api.smarkets.com/v3/events/?type=rugby_union_match&state=upcoming&limit=10&sort=start_datetime,id')
for e in (j or {}).get('events', [])[:4] if isinstance(j, dict) else []:
    s2, m = get(f'https://api.smarkets.com/v3/events/{e["id"]}/markets/')
    p('smarkets', e.get('name'), '|', [x.get('name') for x in (m or {}).get('markets', [])])
